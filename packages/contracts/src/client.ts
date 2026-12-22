import { HttpApiClient } from "effect/http-api";
import { AcademyApi } from "./api";
export const makeClient = (baseUrl: string) => HttpApiClient.make(AcademyApi, { baseUrl });
