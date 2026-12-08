import { CredentialsSignin } from "@auth/core/errors";

export class EmailNotVerifiedError extends CredentialsSignin {
  code = "email_not_verified";
}
