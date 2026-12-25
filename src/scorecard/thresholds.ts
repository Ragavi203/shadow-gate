import type { GraduationBand, PolicyDocument } from "@/core/policy-schema";
import type { ActionType } from "@/types";

function mergeBand(
  base: GraduationBand,
  override?: Partial<GraduationBand>,
): GraduationBand {
  return { ...base, ...override };
}

export function readyThresholds(
  actionType: ActionType,
  policies: PolicyDocument,
): GraduationBand {
  return mergeBand(
    policies.graduation.defaults.ready,
    policies.graduation.overrides[actionType]?.ready,
  );
}

export function reviewThresholds(
  actionType: ActionType,
  policies: PolicyDocument,
): GraduationBand {
  return mergeBand(
    policies.graduation.defaults.review,
    policies.graduation.overrides[actionType]?.review,
  );
}
