/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'

import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Text,
} from 'npm:@react-email/components@0.0.22'

interface MagicLinkEmailProps {
  siteName: string
  confirmationUrl: string
}

export const MagicLinkEmail = ({ siteName, confirmationUrl }: MagicLinkEmailProps) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>Seu link de acesso ao {siteName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={brandSection}>
          <Text style={brand}>
            Sprint<span style={brandAccent}>Flow</span>
          </Text>
        </Section>
        <Heading style={h1}>Seu link de acesso</Heading>
        <Text style={text}>
          Clique no botão abaixo para entrar no <strong>{siteName}</strong>. Este link é válido por alguns minutos.
        </Text>
        <Section style={{ textAlign: 'center', margin: '32px 0' }}>
          <Button style={button} href={confirmationUrl}>Entrar agora</Button>
        </Section>
        <Text style={footer}>Se você não solicitou este link, pode ignorar este email com segurança.</Text>
        <Text style={signature}>— Equipe {siteName}</Text>
      </Container>
    </Body>
  </Html>
)

export default MagicLinkEmail

const main = { backgroundColor: '#ffffff', fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', margin: 0, padding: 0 }
const container = { maxWidth: '560px', margin: '0 auto', padding: '32px 28px' }
const brandSection = { marginBottom: '32px' }
const brand = { fontFamily: '"Space Grotesk", "Inter", sans-serif', fontSize: '26px', fontWeight: 'bold' as const, color: '#0f172a', margin: 0, letterSpacing: '-0.02em' }
const brandAccent = { color: '#2563eb' }
const h1 = { fontFamily: '"Space Grotesk", "Inter", sans-serif', fontSize: '24px', fontWeight: 'bold' as const, color: '#0f172a', margin: '0 0 16px', letterSpacing: '-0.01em' }
const text = { fontSize: '15px', color: '#475569', lineHeight: '1.6', margin: '0 0 16px' }
const button = { backgroundColor: '#2563eb', color: '#ffffff', fontSize: '15px', fontWeight: '600' as const, borderRadius: '12px', padding: '14px 28px', textDecoration: 'none', display: 'inline-block' }
const footer = { fontSize: '13px', color: '#94a3b8', lineHeight: '1.5', margin: '32px 0 16px', paddingTop: '24px', borderTop: '1px solid #e2e8f0' }
const signature = { fontSize: '13px', color: '#64748b', margin: '8px 0 0' }
