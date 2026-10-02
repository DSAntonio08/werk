import type { ComponentProps } from "react";
import { cn } from "cn";
import { Label } from "@/components/ui/label";

function Field({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="field" className={cn("grid w-full gap-1.5", className)} {...props} />;
}

function FieldLabel({ className, ...props }: ComponentProps<typeof Label>) {
  return <Label data-slot="field-label" className={className} {...props} />;
}

function FieldDescription({ className, ...props }: ComponentProps<"p">) {
  return (
    <p data-slot="field-description" className={cn("text-sm text-muted-foreground", className)} {...props} />
  );
}

export { Field, FieldLabel, FieldDescription };
