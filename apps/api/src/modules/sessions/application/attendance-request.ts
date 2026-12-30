import type { MyAnswer } from "@meujogo/shared"
import type { AttendanceRequest } from "../domain/attendance.js"

export const REQUEST_OF_ANSWER: Readonly<Record<MyAnswer, AttendanceRequest>> =
  {
    going: "confirm",
    not_going: "decline",
    injured: "injure",
    recovered: "recover",
  }
