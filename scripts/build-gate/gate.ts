export type BuildStage = "dry-check" | "minimal-runnable" | "contract-verify";

export interface BuildRequest {
  goal: string;
  stage: BuildStage;
  requestedFiles: string[];
  allowFullAppBatch?: boolean;
  hasConfirmedLogForBackend?: boolean;
}

export interface GateDecision {
  allowed: boolean;
  reason?: string;
  normalizedBatch?: {
    stage: BuildStage;
    maxSteps: 1;
    allowedFiles: string[];
    forbiddenTouches: string[];
    promptHeader: string;
  };
}

const FORBIDDEN_PATHS = [
  "supabase/functions/dynamic-task",
  ".github/workflows",
  "github-workflows",
];

const ALLOWED_REFERENCE_PREFIX = "racing-world/";

export function evaluateBuildRequest(req: BuildRequest): GateDecision {
  // 1. رفض البناء الكامل في دفعة واحدة
  if (req.allowFullAppBatch || req.requestedFiles.length > 3) {
    return {
      allowed: false,
      reason: "مرفوض: لا يُسمح بطلب بناء تطبيق كامل دفعة واحدة. قسّمه إلى بوابة واحدة (dry-check -> minimal-runnable -> contract-verify).",
    };
  }

  // 2. حظر المسارات المحظورة ما لم يوجد سطر خطأ مؤكد من Logs
  const touchesForbidden = req.requestedFiles.some((p) =>
    FORBIDDEN_PATHS.some((f) => p.includes(f))
  );
  if (touchesForbidden && !req.hasConfirmedLogForBackend) {
    return {
      allowed: false,
      reason: "مرفوض: لمس dynamic-task أو مسارات GitHub ممنوع دون سطر خطأ فعلي من Logs.",
    };
  }

  // 3. حصر الكتابة ضمن مرجع racing-world
  const safeFiles = req.requestedFiles.filter((p) => p.startsWith(ALLOWED_REFERENCE_PREFIX));
  if (safeFiles.length === 0) {
    return {
      allowed: false,
      reason: "مرفوض: يجب تحديد ملف واحد على الأقل داخل racing-world/.",
    };
  }

  return {
    allowed: true,
    normalizedBatch: {
      stage: req.stage,
      maxSteps: 1,
      allowedFiles: safeFiles.slice(0, 1), // خطوة واحدة = ملف واحد كحد أقصى في الدفعة
      forbiddenTouches: FORBIDDEN_PATHS,
      promptHeader: [
        `المرحلة: ${req.stage} (خطوة واحدة فقط، ممنوع بناء تطبيق كامل أو إضافة TODO).`,
        `الملف المسموح: ${safeFiles[0]}`,
        `ممنوع لمس: ${FORBIDDEN_PATHS.join(", ")}`,
      ].join("\n"),
    },
  };
}
