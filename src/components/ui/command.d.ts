import * as React from "react";

type CommandProps = React.HTMLAttributes<HTMLDivElement> & {
  shouldFilter?: boolean;
  filter?: (value: string, search: string) => number;
  value?: string;
  onValueChange?: (value: string) => void;
  loop?: boolean;
};

type CommandInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange"> & {
  value?: string;
  onValueChange?: (search: string) => void;
};

type CommandItemProps = React.HTMLAttributes<HTMLDivElement> & {
  value?: string;
  onSelect?: (value: string) => void;
  disabled?: boolean;
  "data-asset-id"?: number | string;
  "data-asset-class"?: string;
};

export const Command: React.ForwardRefExoticComponent<CommandProps & React.RefAttributes<HTMLDivElement>>;
export const CommandDialog: React.FC<React.ComponentProps<typeof Command> & { open?: boolean; onOpenChange?: (open: boolean) => void }>;
export const CommandInput: React.ForwardRefExoticComponent<CommandInputProps & React.RefAttributes<HTMLInputElement>>;
export const CommandList: React.ForwardRefExoticComponent<React.HTMLAttributes<HTMLDivElement> & React.RefAttributes<HTMLDivElement>>;
export const CommandEmpty: React.ForwardRefExoticComponent<React.HTMLAttributes<HTMLDivElement> & React.RefAttributes<HTMLDivElement>>;
export const CommandGroup: React.ForwardRefExoticComponent<React.HTMLAttributes<HTMLDivElement> & { heading?: React.ReactNode } & React.RefAttributes<HTMLDivElement>>;
export const CommandItem: React.ForwardRefExoticComponent<CommandItemProps & React.RefAttributes<HTMLDivElement>>;
export const CommandShortcut: React.FC<React.HTMLAttributes<HTMLSpanElement>>;
export const CommandSeparator: React.ForwardRefExoticComponent<React.HTMLAttributes<HTMLDivElement> & React.RefAttributes<HTMLDivElement>>;
