/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'

import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from 'npm:@react-email/components@0.0.22'

interface SignupEmailProps {
  siteName: string
  siteUrl: string
  recipient: string
  confirmationUrl: string
}

export const SignupEmail = ({ siteName, siteUrl, recipient, confirmationUrl }: SignupEmailProps) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>Confirme seu email no {siteName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={brandSection}>
          <Text style={brand}>
            Sprint<span style={brandAccent}>Flow</span>
          </Text>
        </Section>
        <Heading style={h1}>Bem-vindo ao {siteName}!</Heading>
        <Text style={text}>
          Obrigado por criar sua conta. Para começar a organizar seus sprints e roadmap, confirme seu email{' '}
          <Link href={`mailto:${recipient}`} style={link}>{recipient}</Link>{' '}clicando no botão abaixo.
        </Text>
        <Section style={{ textAlign: 'center', margin: '32px 0' }}>
          <Button style={button} href={confirmationUrl}>Confirmar email</Button>
        </Section>
        <Text style={text}>Após a confirmação, você terá acesso completo a:</Text>
        <Text style={listItem}>✓ Roadmap visual com Kanban e lista</Text>
        <Text style={listItem}>✓ Gestão de sprints e itens</Text>
        <Text style={listItem}>✓ Colaboração com sua equipe</Text>
        <Text style={footer}>Se você não criou esta conta, pode ignorar este email com segurança.</Text>
        <Text style={signature}>— Equipe <Link href={siteUrl} style={link}>{siteName}</Link></Text>
      </Container>
    </Body>
  </Html>
)

export default SignupEmail

const main = { backgroundColor: '#ffffff', fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', margin: 0, padding: 0 }
const container = { maxWidth: '560px', margin: '0 auto', padding: '32px 28px' }
const brandSection = { marginBottom: '32px' }
const brand = { fontFamily: '"Space Grotesk", "Inter", sans-serif', fontSize: '26px', fontWeight: 'bold' as const, color: '#0f172a', margin: 0, letterSpacing: '-0.02em' }
const brandAccent = { color: '#2563eb' }
const h1 = { fontFamily: '"Space Grotesk", "Inter", sans-serif', fontSize: '24px', fontWeight: 'bold' as const, color: '#0f172a', margin: '0 0 16px', letterSpacing: '-0.01em' }
const text = { fontSize: '15px', color: '#475569', lineHeight: '1.6', margin: '0 0 16px' }
const listItem = { fontSize: '14px', color: '#334155', lineHeight: '1.6', margin: '4px 0' }
const link = { color: '#2563eb', textDecoration: 'none', fontWeight: '600' as const }
const button = { backgroundColor: '#2563eb', color: '#ffffff', fontSize: '15px', fontWeight: '600' as const, borderRadius: '12px', padding: '14px 28px', textDecoration: 'none', display: 'inline-block' }
const footer = { fontSize: '13px', color: '#94a3b8', lineHeight: '1.5', margin: '32px 0 16px', paddingTop: '24px', borderTop: '1px solid #e2e8f0' }
const signature = { fontSize: '13px', color: '#64748b', margin: '8px 0 0' }
