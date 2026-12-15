const paths = {
  arrow: "M4 12h16m-7-7 7 7-7 7",
  sound: "M11 4 5 9H2v6h3l6 5z M15 8q4 4 0 8 M18 4q8 8 0 16",
  silent: "M11 4 5 9H2v6h3l6 5z M16 9l6 6m0-6-6 6",
  map: "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16m6-14v16",
  cube: "M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5m-9 5v10",
  photo: "M3 4h18v16H3z M3 16l6-6 6 6 3-3 3 3 M15 8h.1",
  receipt: "M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2z M9 9h6m-6 5h4",
  replay: "M3 11a9 9 0 1 1 2 7m-2-13v6h6",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M9.5 9a2.6 2.6 0 1 1 4 2.3q-1.5.7-1.5 2 M12 16.5h.01",
  close: "M6 6l12 12M18 6 6 18",
  fullscreen: "M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5",
  shrink: "M8 4v5H3m18 0h-5V4M3 15h5v5m8 0v-5h5",
  case: "M3 7h18v12H3zM9 7V4h6v3M7 7v12M17 7v12",
  check: "m5 12 5 5 9-10",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Logo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 44 44" width="44" height="44" fill="none">
      <circle cx="22" cy="22" r="22" fill="#066356" />
      <circle cx="23" cy="15" r="7" fill="#ffbc52" />
      <path d="M3 27Q16 12 24 21T41 21V30H5" fill="#066356" />
      <path
        d="M7 25Q14 18 22 23T37 22M10 30Q16 26 22 29T34 28M15 35Q18 33 22 35T29 35"
        stroke="#fffbe9"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
