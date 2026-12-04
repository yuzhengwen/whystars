import NextAuth from "next-auth"
import { PrismaAdapter } from "@auth/prisma-adapter"
import GitHub from "next-auth/providers/github"
import { prisma } from "@/lib/prisma"
import Google from "next-auth/providers/google"

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  providers: [
    // GitHub now returns `iss` in the OAuth callback; without an explicit
    // issuer, Auth.js compares it against its placeholder "https://authjs.dev"
    // and rejects the login ("unexpected iss response parameter value").
    GitHub({ issuer: "https://github.com/login/oauth" }),
    Google,
  ],
  trustHost: true,
  session: {
    strategy: "jwt",
  },
  callbacks: {
    // With the JWT strategy, Auth.js does not expose the user id on the session
    // by default. token.sub holds the adapter's User.id, so forward it.
    session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub
      }
      return session
    },
  },
})

/**
 * Returns the authenticated user's id, or null if there is no valid session.
 * Always use this before user-scoped DB queries: passing `undefined` as a
 * Prisma filter value removes the filter entirely.
 */
export async function getUserId(): Promise<string | null> {
  const session = await auth()
  const id = session?.user?.id
  return typeof id === "string" && id.length > 0 ? id : null
}
