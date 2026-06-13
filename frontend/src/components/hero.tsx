import { BrainIcon, SparklesIcon } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function Hero() {
  return (
    <Card className="border-primary/20 bg-gradient-to-br from-primary/5 via-transparent to-transparent p-4 rounded-lg">
      <CardHeader>
        <div className="flex items-center gap-2 mb-2">
          <BrainIcon className="size-8 text-primary" />
          <SparklesIcon className="size-4 text-primary/70" />
        </div>
        <CardTitle className="text-3xl font-bold tracking-tight">
          Welcome to W.I.N.S.T.O.N
        </CardTitle>
        <CardDescription className="text-base mt-2">
          <span className="font-semibold text-foreground">W</span>ise{" "}
          <span className="font-semibold text-foreground">I</span>ntelligent{" "}
          <span className="font-semibold text-foreground">N</span>eural{" "}
          <span className="font-semibold text-foreground">S</span>ystem for{" "}
          <span className="font-semibold text-foreground">T</span>ransaction{" "}
          <span className="font-semibold text-foreground">O</span>rganization
          and <span className="font-semibold text-foreground">N</span>avigation
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="text-sm text-muted-foreground space-y-2">
          <p>
            Your AI-powered assistant for intelligent transaction
            categorisation. W.I.N.S.T.O.N uses machine learning to suggest
            categories based on transaction patterns, helping you organise your
            financial data faster.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
