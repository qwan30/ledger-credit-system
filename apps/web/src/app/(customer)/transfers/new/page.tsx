import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function NewTransferPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Create transfer</CardTitle>
        <CardDescription>
          Customer transfer workspace routed through the authenticated Next.js
          BFF to the NestJS ledger transfers endpoint with integer minor-unit
          validation.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-xs text-muted sm:text-sm">
        Required inputs: source account, destination account, idempotency key,
        integer VND minor units, and customer confirmation.
      </CardContent>
    </Card>
  );
}
