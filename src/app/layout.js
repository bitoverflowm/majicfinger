import './globals.css'
import Script from 'next/script'
import { GoogleAnalytics } from '@next/third-parties/google'

import { GeistMono } from 'geist/font/mono'
import { GeistSans } from 'geist/font/sans'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { VisitorJourneyInit } from '@/components/analytics/VisitorJourneyInit'
import { NewsletterPopup } from '@/components/newsletter/newsletter-popup'
import { DesktopOnlyDialog } from '@/components/desktop-only/desktop-only-dialog'
import { ProjectLaunchOverlay } from '@/components/projects/projectLaunchLoading'
import { JarvisRoot } from '@/components/jarvis/JarvisRoot'
import { isJarvisUiEnabled } from '@/lib/jarvis/ui/flag'

export { metadata } from './metadata'

export const viewport = {
  themeColor: 'black',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }) {
  const fontVariables = `${GeistSans.variable} ${GeistMono.variable}`

  return (
    <html lang="en" suppressHydrationWarning className={fontVariables}>
      <body className="antialiased font-sans bg-background">
        <Script id="ms-clarity" strategy="afterInteractive">
          {`(function(c,l,a,r,i,t,y){
              c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
              t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
              y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
            })(window, document, "clarity", "script", "l5zqf94lap");`}
        </Script>
        <GoogleAnalytics gaId="G-WLN6YMVHF1" />
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          enableColorScheme
          disableTransitionOnChange
        >
          <VisitorJourneyInit />
          <JarvisRoot enabled={isJarvisUiEnabled()}>
            {children}
          </JarvisRoot>
          <ProjectLaunchOverlay />
          <NewsletterPopup />
          <DesktopOnlyDialog />
          <Toaster />
          <Sonner />
        </ThemeProvider>
        {/* Glide Data Grid overlay editor mounts here (type-to-edit / double-click). */}
        <div id="portal" />
      </body>
    </html>
  )
}
