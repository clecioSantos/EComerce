// Use the patched SMTP release independently of Auth.js's optional mail provider.
declare module "auth-mailer" {
  import nodemailer from "nodemailer";
  export default nodemailer;
}
