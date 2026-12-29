import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { prisma } from '@/lib/prisma'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = searchParams.get('next') ?? '/'

  if (code) {
    const supabase = createClient()
    const { error, data } = await supabase.auth.exchangeCodeForSession(code)
    
    if (!error && data.user) {
      // Create user in MongoDB if not exists
      const email = data.user.email!
      
      const existingUser = await prisma.user.findUnique({
        where: { email },
      })

      if (!existingUser) {
        const metadata = data.user.user_metadata || {}
        const displayName =
          metadata.full_name ||
          metadata.name ||
          [metadata.first_name, metadata.last_name].filter(Boolean).join(' ') ||
          email.split('@')[0]

        await prisma.user.create({
          data: {
            email,
            name: displayName,
            role: 'CUSTOMER',
          },
        })
      }
      
      return NextResponse.redirect(`${origin}${next}`)
    }
  }

  // return the user to an error page with some instructions
  return NextResponse.redirect(`${origin}/login?error=Invalid_Auth_Code`)
}
