import { McpServer } from "@modelcontextprotocol/server";
import type { Principal } from "@shisetsu-viewer/shared/auth0";

import type { DataSource, WritableDataSource } from "../data/dataSource.ts";
import { registerGuidePrompt } from "./prompts/guide.ts";
import { registerSearchAvailableRoomsPrompt } from "./prompts/searchAvailableRooms.ts";
import { registerMunicipalitiesResource } from "./resources/municipalities.ts";
import { registerReservationSystemsResource } from "./resources/reservationSystems.ts";
import { registerGetInstitutionDetail } from "./tools/getInstitutionDetail.ts";
import { registerGetInstitutionReservations } from "./tools/getInstitutionReservations.ts";
import { registerListInstitutions } from "./tools/listInstitutions.ts";
import { registerSearchReservations } from "./tools/searchReservations.ts";
import { registerUpsertInstitutions } from "./tools/upsertInstitutions.ts";
import { registerUpsertReservations } from "./tools/upsertReservations.ts";

export type ReservationAccess = "none" | "search" | "all";

export function reservationAccessOf(principal: Principal | null): ReservationAccess {
  if (principal?.role !== "user") return "none";
  return principal.trial === "active" ? "search" : "all";
}

export function createServer(options: {
  dataSource: DataSource;
  reservations: ReservationAccess;
  write?: WritableDataSource | undefined;
}): McpServer {
  const server = new McpServer({
    name: "shisetsu-viewer",
    version: "0.3.0",
  });

  registerMunicipalitiesResource(server);
  registerReservationSystemsResource(server);

  registerGuidePrompt(server);
  registerSearchAvailableRoomsPrompt(server);

  registerListInstitutions(server, options.dataSource);
  registerGetInstitutionDetail(server, options.dataSource);

  if (options.reservations === "all") {
    registerGetInstitutionReservations(server, options.dataSource);
  }
  if (options.reservations !== "none") {
    registerSearchReservations(server, options.dataSource);
  }

  if (options.write) {
    registerUpsertReservations(server, options.write);
    registerUpsertInstitutions(server, options.write);
  }

  return server;
}
