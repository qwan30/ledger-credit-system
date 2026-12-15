import { z } from "zod";
import { createRailSimulator } from "../payment-rail-simulator/server";

const path = z.string().min(1).parse(process.env.RAIL_SIMULATOR_STORE);
const token = z.string().min(16).parse(process.env.RAIL_SIMULATOR_TOKEN);
const port = z.coerce.number().int().min(0).max(65535).parse(process.env.RAIL_SIMULATOR_PORT ?? 0);
void createRailSimulator({ port, token, storePath: path }).then(({ origin }) => {
  process.send?.({ signal: "ready", origin });
}).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
