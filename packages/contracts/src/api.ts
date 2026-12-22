import { HttpApi } from "effect/http-api";
import { DirectoryGroup } from "./directory";
import { IdentityGroup } from "./identity";

export const AcademyApi = HttpApi.make("academy").add(IdentityGroup, DirectoryGroup);
