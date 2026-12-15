export function libpqLoopback(password: string, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const child = Object.fromEntries(Object.entries(env).filter(([key]) => !/^PG/i.test(key)));
  return { ...child, PGHOSTADDR: "127.0.0.1", PGPASSWORD: password, PGSSLMODE: "disable" };
}
