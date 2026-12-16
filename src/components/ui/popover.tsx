import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";

import { useOpenBelow } from "@/hooks/useOpenBelow";
import { cn } from "@/lib/utils";

const Popover = PopoverPrimitive.Root;

const PopoverTrigger = PopoverPrimitive.Trigger;

const PopoverClose = PopoverPrimitive.Close;

const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = "center", sideOffset = 4, side = "bottom", ...props }, ref) => {
  const contentRef = useOpenBelow(ref, side === "bottom");
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        ref={contentRef}
        side={side}
        collisionPadding={8}
        align={align}
        sideOffset={sideOffset}
        className={cn(
          "z-50 max-h-[--room-below] w-72 overflow-y-auto overscroll-contain rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
          // Lista com busca: só os itens rolam, a busca fica sempre à vista.
          "[&:has(>[cmdk-root])]:flex [&:has(>[cmdk-root])]:flex-col [&:has(>[cmdk-root])]:overflow-hidden",
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
});
PopoverContent.displayName = PopoverPrimitive.Content.displayName;

export { Popover, PopoverClose, PopoverTrigger, PopoverContent };
