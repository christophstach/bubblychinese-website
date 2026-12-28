import { HttpApi } from "effect/http-api";
import { AuthGroup } from "./auth";
import { DirectoryGroup } from "./directory";
import { GuestLessonGroup, IntroductionGroup } from "./guests";
import { IdentityGroup } from "./identity";
import { InvitationGroup } from "./invitations";
import { AdminLessonGroup, CalendarGroup, LessonGroup, RulesGroup, ZoomGroup } from "./lessons";
import { GuestGroup, OrderGroup } from "./orders";

export const AcademyApi = HttpApi.make("academy").add(
  IdentityGroup,
  AuthGroup,
  DirectoryGroup,
  InvitationGroup,
  GuestGroup,
  OrderGroup,
  RulesGroup,
  CalendarGroup,
  ZoomGroup,
  LessonGroup,
  AdminLessonGroup,
  GuestLessonGroup,
  IntroductionGroup,
);
