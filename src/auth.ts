import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";

import { prisma } from "@/lib/db/prisma";
import { authorizeCustomer } from "@/modules/customers/email-auth.service";
import { googleConfigured } from "@/lib/auth/options";
import { mergeGuestCartIntoUserCart, readCartToken } from "@/modules/cart/cart.service";

/**
 * Sessões JWT com versão conferida no banco pelo DAL. O adapter persiste
 * os vínculos Google; senhas e permissões continuam na tabela `users`.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    ...(googleConfigured()
      ? [
          Google({
            clientId: process.env.AUTH_GOOGLE_ID,
            clientSecret: process.env.AUTH_GOOGLE_SECRET,
            authorization: { params: { prompt: "select_account" } },
            profile(profile) {
              return {
                id: profile.sub,
                name: profile.name,
                email: profile.email?.trim().toLowerCase(),
                image: profile.picture,
              };
            },
          }),
        ]
      : []),
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "E-mail", type: "email" },
        password: { label: "Senha", type: "password" },
      },
      authorize: authorizeCustomer,
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== "google") return true;
      if (profile?.email_verified !== true || typeof profile.email !== "string")
        return false;
      if (
        !user.email ||
        user.email.trim().toLowerCase() !== profile.email.trim().toLowerCase()
      )
        return false;
      // Linking an existing account requires its current authenticated session;
      // Auth.js never automatically merges accounts just because emails match.
      const session = await auth();
      if (session?.user?.id) {
        const current = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { email: true },
        });
        if (
          !current ||
          current.email.toLowerCase() !== profile.email.trim().toLowerCase()
        )
          return "/conta?google=wrong-email";
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        const current = await prisma.user.findUnique({
          where: { id: user.id },
          select: { sessionVersion: true },
        });
        token.sessionVersion = current?.sessionVersion ?? 0;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = (token.id as string) ?? token.sub ?? "";
        session.user.role = (token.role as typeof session.user.role) ?? "CUSTOMER";
        session.user.sessionVersion =
          typeof token.sessionVersion === "number" ? token.sessionVersion : 0;
      }
      return session;
    },
  },
  events: {
    async signIn({ user, account }) {
      // Only Google profiles with email_verified=true pass the callback above.
      if (account?.provider === "google") {
        await prisma.user.update({
          where: { id: user.id },
          data: { emailVerified: new Date() },
        });
        const cartToken = await readCartToken();
        if (cartToken) await mergeGuestCartIntoUserCart(user.id!, cartToken);
      }
    },
  },
});
