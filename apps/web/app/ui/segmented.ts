/** The look shared by tabs and one-of-several switches. */
export const SEGMENT_ROW = "grid grid-flow-col auto-cols-auto gap-1 rounded-lg bg-[rgba(2,4,8,0.55)] p-[3px] select-none";
export const SEGMENT = "cursor-pointer rounded-md border border-transparent px-2 py-1.5 text-f13 font-bold text-muted phone:min-h-10 data-[state=active]:border-teal/35 data-[state=active]:bg-teal/18 data-[state=active]:text-[#99f6e4] data-[state=on]:border-teal/35 data-[state=on]:bg-teal/18 data-[state=on]:text-[#99f6e4]";

export interface Option<T extends string> {
  readonly id: T;
  readonly label: string;
}
