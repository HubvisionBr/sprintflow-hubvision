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

interface RecoveryEmailProps {
  siteName: string
  confirmationUrl: string
}

export const RecoveryEmail = ({
  siteName,
  confirmationUrl,
}: RecoveryEmailProps) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>Redefina sua senha do {siteName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={brandSection}>
          <Text style={brand}>
            Sprint<span style={brandAccent}>Flow</span>
          </Text>
        </Section>
        <Heading style={h1}>Redefinir sua senha</Heading>
        <Text style={text}>
          Recebemos um pedido para redefinir a senha da sua conta no{' '}
          <strong>{siteName}</strong>. Clique no botão abaixo para criar uma nova senha.
        </Text>
        <Section style={{ textAlign: 'center', margin: '32px 0' }}>
          <Button style={button} href={confirmationUrl}>
            Redefinir senha
          </Button>
        </Section>
        <Text style={text}>Este link expira em alguns minutos por segurança.</Text>
        <Text style={footer}>
          Se você não solicitou a redefinição de senha, pode ignorar este email com segurança — sua senha continuará a mesma.
        </Text>
        <Text style={signature}>— Equipe {siteName}</Text>
      </Container>
    </Body>
  </Html>
)

export default RecoveryEmail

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
