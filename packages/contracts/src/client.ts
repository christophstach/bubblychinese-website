import { HttpApiClient } from "effect/http-api";
import { AcademyApi } from "./identity";
export const makeClient = (baseUrl: string) => HttpApiClient.make(AcademyApi, { baseUrl });
