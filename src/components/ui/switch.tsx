'use client';

import * as React from 'react';
import { Switch as RSwitch } from 'radix-ui';
import { cn } from '@/lib/utils';

export const Switch = React.forwardRef<HTMLButtonElement, React.ComponentPropsWithoutRef<typeof RSwitch.Root>>(
  ({ className, ...props }, ref) => (
    <RSwitch.Root
      ref={ref}
      className={cn(
        'peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 data-[state=checked]:bg-[#1D4ED8] data-[state=unchecked]:bg-slate-300 dark:data-[state=unchecked]:bg-slate-700',
        className,
      )}
      {...props}
    >
      <RSwitch.Thumb className="pointer-events-none block h-5 w-5 rounded-full bg-white shadow-xs ring-0 transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0" />
    </RSwitch.Root>
  ),
);
Switch.displayName = 'Switch';
