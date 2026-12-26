// The way to the page of all that was said (said/page.tsx), at what somebody looks for.
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';
export const to = (o: Record<string, string | number>) => `/admin/wireless/said?${new URLSearchParams(Object.entries(o).filter(([, v]) => v).map(([k, v]) => [k, String(v)]))}#${o.on ? 'here' : 'log'}`;
