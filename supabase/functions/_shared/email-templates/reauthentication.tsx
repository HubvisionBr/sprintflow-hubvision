/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'

import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Text,
} from 'npm:@react-email/components@0.0.22'

interface ReauthenticationEmailProps {
  token: string
}

export const ReauthenticationEmail = ({ token }: ReauthenticationEmailProps) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>Seu código de verificação</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={brandSection}>
          <Text style={brand}>
            Sprint<span style={brandAccent}>Flow</span>
          </Text>
        </Section>
        <Heading style={h1}>Confirmar identidade</Heading>
        <Text style={text}>Use o código abaixo para confirmar sua identidade:</Text>
        <Section style={codeBox}>
          <Text style={codeStyle}>{token}</Text>
        </Section>
        <Text style={footer}>Este código expira em alguns minutos. Se você não solicitou, pode ignorar este email com segurança.</Text>
      </Container>
    </Body>
  </Html>
)

export default ReauthenticationEmail

const main = { backgroundColor: '#ffffff', fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', margin: 0, padding: 0 }
const container = { maxWidth: '560px', margin: '0 auto', padding: '32px 28px' }
const brandSection = { marginBottom: '32px' }
const brand = { fontFamily: '"Space Grotesk", "Inter", sans-serif', fontSize: '26px', fontWeight: 'bold' as const, color: '#0f172a', margin: 0, letterSpacing: '-0.02em' }
const brandAccent = { color: '#2563eb' }
const h1 = { fontFamily: '"Space Grotesk", "Inter", sans-serif', fontSize: '24px', fontWeight: 'bold' as const, color: '#0f172a', margin: '0 0 16px', letterSpacing: '-0.01em' }
const text = { fontSize: '15px', color: '#475569', lineHeight: '1.6', margin: '0 0 16px' }
const codeBox = { backgroundColor: '#f1f5f9', borderRadius: '12px', padding: '20px', textAlign: 'center' as const, margin: '24px 0' }
const codeStyle = { fontFamily: '"Space Grotesk", "Courier New", monospace', fontSize: '32px', fontWeight: 'bold' as const, color: '#2563eb', letterSpacing: '0.2em', margin: 0 }
const footer = { fontSize: '13px', color: '#94a3b8', lineHeight: '1.5', margin: '32px 0 16px', paddingTop: '24px', borderTop: '1px solid #e2e8f0' }
