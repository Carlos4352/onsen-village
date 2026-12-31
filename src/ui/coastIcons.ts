const icons={
  steam:'M4 14c-4 4 1 7 8 7s12-3 8-7M7 4c-4 5 4 5 0 10m5-12c-4 5 4 5 0 10m5-8c-4 5 4 5 0 10',
  dig:'M5 11 2.6 21.4 13 19l1.5-4-5.5-5.5ZM10 14l8-8m-3-3 6 6 1-6ZM5 11l8 8',
  build:'M3 7l9-4 9 4-9 4zM3 7v5l9 4 9-4V7M3 12v5l9 4 9-4v-5m-9-1v5m-5-2.3v5m10-5v5',
  bucket:'M3 8q9 3 18 0l-2 12q-7 3-14 0zM5 8V6c0-6 14-6 14 0v2M4 13q8 3 16 0M9 11l.5 9m5.5-9-.5 9',
  road:'M3 20l5-6V8l5-5m-2 18 5-6V9l6-6M6 17l7 1M8 12h8M9 7l8 1',
  erase:'m3 12 10-10 9 9-10 10H9l-6-6zM7 8l9 9M11 21h10',
  entry:'M6 21V6a3 3 0 0 1 6 0m4 15V6a3 3 0 0 1 6 0M6 9h10M6 14h10M6 19h10',
  lamp:'M9 20h6M12 3v1M7 5h10M6 6c-4 4-3 10 1 12h10c4-2 5-8 1-12M10 6c-2 4-2 9 0 12m4-12c2 4 2 9 0 12M12 20v3',
  bridge:'M2 16Q12 6 22 16M2 12Q12 2 22 12M5 10V19M19 10V19M12 7V11M2 21q4-3 8 0t8 0h4',
  gate:'M4 21V4h16v17M2 4h20M5 8h14M5 12h14M5 16h14M12 4V1M9 1h6M7 21q2-2 4 0t5 0',
  brush:'M10 13 20 2l2 2-10 11M6 11l8 8-8 3-4-4zM5 20l2-3',
  eye:'M2 12q10-16 20 0-10 16-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  train:'M6 3h12q2 0 2 3v10q0 2-3 2H7q-3 0-3-2V6q0-3 2-3ZM4 11h16M12 3v8m-5 4h1m8 0h1M8 18l-4 4m12-4 4 4',
  coin:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9h6v6H9z',
  menu:'M4 6h16M4 12h16M4 18h16',
  pause:'M8 5v14m8-14v14',play:'M6 4v16l13-8z',close:'M5 5l14 14M5 19 19 5',
};
export function icon(id:keyof typeof icons){
  return '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[id]+'"/></svg>';
}
