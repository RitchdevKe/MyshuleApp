/** Client-safe money formatter used across Operations > Inventory / Procurement / Assets. */
export const fmtKES = (n: number | null | undefined) => `KES ${Math.round(Number(n) || 0).toLocaleString("en-KE")}`;
