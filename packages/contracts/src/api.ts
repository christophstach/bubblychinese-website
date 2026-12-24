import { HttpApi } from "effect/http-api";
import { DirectoryGroup } from "./directory";
import { GuestLessonGroup, IntroductionGroup } from "./guests";
import { IdentityGroup } from "./identity";
import { InvitationGroup } from "./invitations";
import { AdminLessonGroup, CalendarGroup, LessonGroup, RulesGroup } from "./lessons";
import { GuestGroup, OrderGroup } from "./orders";

export const AcademyApi = HttpApi.make("academy").add(
  IdentityGroup,
  DirectoryGroup,
  InvitationGroup,
  GuestGroup,
  OrderGroup,
  RulesGroup,
  CalendarGroup,
  LessonGroup,
  AdminLessonGroup,
  GuestLessonGroup,
  IntroductionGroup,
);
