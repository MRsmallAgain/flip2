#!/usr/bin/env bash
# List and optionally delete unattached (available) EBS volumes; report AMI-backed snapshots.
# Prevents bridge/ASG leaks (DeleteOnTermination: false) from recurring bills.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

usage() {
  cat <<EOF
Usage: aws-ebs-cleanup.sh [--dry-run] [--delete] [--size GB] [--region REGION]

List available EBS volumes (not attached to any instance). With --delete, remove them
one-by-one (AWS does not support batch delete-volume).

  --dry-run   List only (default if --delete omitted)
  --delete    Actually delete listed available volumes matching --size
  --size N    Only volumes of size N GiB (default: 80 — flip2burn-bridge root gp3)
  --region    AWS region (default: us-east-1 or \$FLIP2_SITE_REGION)

Snapshots: prints owned snapshots and which AMIs reference them. Does not delete
snapshots unless you deregister AMIs first (not automated here).

Requires: aws login (see pipeline/deploy/AWS-LOGIN.md)

Examples:
  bash pipeline/deploy/aws-ebs-cleanup.sh
  bash pipeline/deploy/aws-ebs-cleanup.sh --size 80
  bash pipeline/deploy/aws-ebs-cleanup.sh --delete --size 80
EOF
}

REGION="${FLIP2_SITE_REGION:-us-east-1}"
SIZE=80
DO_DELETE=0

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DO_DELETE=0; shift ;;
    --delete) DO_DELETE=1; shift ;;
    --size) SIZE="${2:?}"; shift 2 ;;
    --region) REGION="${2:?}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown: $1" >&2; usage >&2; exit 1 ;;
  esac
done

command -v aws >/dev/null || { echo "aws CLI not found" >&2; exit 1; }

if ! aws sts get-caller-identity --region "$REGION" >/dev/null 2>&1; then
  echo "AWS session not valid. Run:" >&2
  echo "  bash $ROOT/pipeline/deploy/aws-login-same-device-bg.sh" >&2
  exit 1
fi

echo "==> Account: $(aws sts get-caller-identity --query Arn --output text)"
echo "==> Region: $REGION"

# --- Snapshots (informational) ------------------------------------------------
echo ""
echo "=== Owned snapshots (not deleted by this script) ==="
mapfile -t AMI_SNAPS < <(
  aws ec2 describe-images --region "$REGION" --owners self \
    --query 'Images[].BlockDeviceMappings[?Ebs.SnapshotId!=null].Ebs.SnapshotId' \
    --output text 2>/dev/null | tr '\t' '\n' | sort -u
)

aws ec2 describe-snapshots --region "$REGION" --owner-ids self \
  --query 'Snapshots[*].[SnapshotId,VolumeSize,StartTime,Description]' \
  --output text | while IFS=$'\t' read -r sid gb start desc; do
  [[ -n "$sid" ]] || continue
  ref=""
  for a in "${AMI_SNAPS[@]}"; do
    [[ "$a" == "$sid" ]] && { ref=" [AMI]"; break; }
  done
  printf '  %s  %s GiB  %s%s\n' "$sid" "$gb" "$start" "$ref"
done

# --- Available volumes --------------------------------------------------------
list="$(mktemp)"
trap 'rm -f "$list"' EXIT

aws ec2 describe-volumes --region "$REGION" \
  --filters Name=status,Values=available "Name=size,Values=$SIZE" \
  --query 'Volumes[*].VolumeId' --output text | tr '\t' '\n' | sed '/^$/d' >"$list"

count=$(wc -l <"$list" | tr -d ' ')
total_gib=$((count * SIZE))

echo ""
echo "=== Available volumes (unattached), size=${SIZE} GiB ==="
echo "Count: $count  (~${total_gib} GiB storage if all gp3)"

if [ "$count" -eq 0 ]; then
  echo "Nothing to clean."
  exit 0
fi

if [ "$DO_DELETE" -eq 0 ]; then
  echo ""
  echo "Dry-run / list only. To delete:"
  echo "  bash $0 --delete --size $SIZE --region $REGION"
  head -20 "$list" | sed 's/^/  /'
  [ "$count" -gt 20 ] && echo "  ... and $((count - 20)) more"
  exit 0
fi

echo ""
echo "Deleting $count volumes (one API call each)..."
del=0
fail=0
n=0
while read -r vid; do
  [[ -n "$vid" ]] || continue
  n=$((n + 1))
  if aws ec2 delete-volume --region "$REGION" --volume-id "$vid" 2>/dev/null; then
    del=$((del + 1))
  else
    fail=$((fail + 1))
    echo "FAIL: $vid" >&2
  fi
  if (( n % 25 == 0 )); then
    echo "progress: $n/$count deleted=$del failed=$fail"
  fi
done <"$list"

remain=$(aws ec2 describe-volumes --region "$REGION" \
  --filters Name=status,Values=available "Name=size,Values=$SIZE" \
  --query 'length(Volumes)' --output text)

echo ""
echo "DONE: deleted=$del failed=$fail remaining_available_size_${SIZE}=$remain"
