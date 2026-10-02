import type { ApprovalPolicy } from "@rokura/protocol";

export const POLICIES: { value: ApprovalPolicy; label: string; detail: string }[] = [
  { value: "read-only", label: "Read only", detail: "Can look at your files, never change them." },
  { value: "ask", label: "Ask before changes", detail: "Every edit and command waits for your approval." },
  { value: "auto", label: "Auto", detail: "Works on its own and only asks for risky commands." },
];
