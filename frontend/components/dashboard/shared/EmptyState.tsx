import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import type { EmptyStateProps } from "@/types/dashboard";

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
    return (
        <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-12">
                <div className="mx-auto w-fit rounded-full bg-muted p-4 mb-4 text-muted-foreground [&>svg]:h-7 [&>svg]:w-7">
                    {icon}
                </div>
                <h3 className="text-base font-semibold text-foreground mb-1">{title}</h3>
                <p className="text-sm text-muted-foreground text-center max-w-md mx-auto">
                    {description}
                </p>
                {action && (
                    <Button asChild className="mt-5">
                        <Link href={action.href}>{action.icon}{action.label}</Link>
                    </Button>
                )}
            </CardContent>
        </Card>
    );
}
