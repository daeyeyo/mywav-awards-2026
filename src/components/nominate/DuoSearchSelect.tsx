"use client";

import { memo } from "react";
import { AlertCircle, Users } from "lucide-react";
import { normalizeDuoPair } from "@/lib/constants";
import { MemberSearchSelect } from "@/components/nominate/MemberSearchSelect";
import type { ServerMember } from "@/types/database";

interface DuoSearchSelectProps {
  member1: ServerMember | null;
  member2: ServerMember | null;
  onChange: (m1: ServerMember | null, m2: ServerMember | null) => void;
  existingPairKeys?: string[];
  disabled?: boolean;
}

export const DuoSearchSelect = memo(function DuoSearchSelect({
  member1,
  member2,
  onChange,
  existingPairKeys = [],
  disabled = false,
}: DuoSearchSelectProps) {
  const pairInfo =
    member1 && member2
      ? normalizeDuoPair(member1.discord_id, member2.discord_id)
      : null;
  const isDuplicatePair = Boolean(
    pairInfo && existingPairKeys.includes(pairInfo.duo_pair_key)
  );

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Member 1
          </label>
          <MemberSearchSelect
            value={member1}
            onSelect={(m) => onChange(m, member2)}
            excludeDiscordId={member2?.discord_id ?? null}
            placeholder="Select first member..."
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Member 2
          </label>
          <MemberSearchSelect
            value={member2}
            onSelect={(m) => onChange(member1, m)}
            excludeDiscordId={member1?.discord_id ?? null}
            placeholder="Select second member..."
            disabled={disabled}
          />
        </div>
      </div>

      {member1 && member2 && (
        isDuplicatePair ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-400/35 bg-rose-500/10 px-3.5 py-1.5 text-xs text-rose-200">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>You already nominated this duo pair in this category.</span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 rounded-full border border-fuchsia-400/30 bg-fuchsia-500/10 px-3.5 py-1.5 text-xs text-fuchsia-200">
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span>
              Pair normalized automatically:{" "}
              <strong>
                {[member1, member2]
                  .sort((a, b) => a.discord_id.localeCompare(b.discord_id))
                  .map((m) => m.display_name)
                  .join(" × ")}
              </strong>
            </span>
          </div>
        )
      )}
    </div>
  );
});
