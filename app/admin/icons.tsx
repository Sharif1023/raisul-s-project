const paths={
  overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  content:'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h8',
  appearance:'M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4 1.5 1.5 0 0 1 1-2h2a4 4 0 0 0 4-4c0-4-4-8-9-8zM7.5 11h.01M10 7.5h.01M15 8h.01',
  media:'M4 4h16v16H4zM4 16l5-5 3 3 2-2 6 6M15.5 8h.01',
  seo:'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm6-2 5 5',
  email:'M3 5h18v14H3zM3 7l9 6 9-6',
  leads:'M3 5h18v14H3zM3 7l9 6 9-6',
  analytics:'M4 4v16h16M7 16l4-5 3 2 5-6',
  tracking:'M3 12h4l3-7 4 14 3-7h4',
  history:'M4 10a8 8 0 1 1 1 7M4 5v5h5m3-3v5l3 2',
  team:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8c0-4 3-6 7-6s7 2 7 6',
  audit:'M6 3h12v18H6zM9 8h6m-6 4h6m-6 4h5',
  security:'M12 3 20 6v5c0 5-3.4 8-8 10-4.6-2-8-5-8-10V6l8-3zm-3 9 2 2 4-4',
  account:'M4 5h16v14H4zM8 13c0-2 4-2 4 0m-2-4h.01M14 9h3m-3 4h3',
  external:'M13 4h7v7m0-7-9 9m7 0v6H5V6h6',
  publish:'M12 20V4m-6 6 6-6 6 6',
  menu:'M4 6h16M4 12h16M4 18h16',
  logout:'M10 4H5v16h5M9 12h11m-4-4 4 4-4 4',
} as const;

export function AdminIcon({name}:{name:keyof typeof paths}) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]}/></svg>;
}
