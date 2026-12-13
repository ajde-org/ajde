import "server-only";
import { studentApiContext } from "@/lib/auth/student-api-auth";

export function offerApiContext() {
  return studentApiContext("preparing a ride", 503);
}
