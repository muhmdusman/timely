'use client'

import { Bug, Lightbulb, MessageSquare, Send } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Textarea } from '@/components/ui/input'
import { SegmentedControl } from '@/components/ui/misc'
import { toast } from '@/components/ui/toast'
import { useAuth } from '@/lib/auth/auth-provider'
import { APP_VERSION, FEEDBACK_ACCESS_KEY, GITHUB_URL } from '@/lib/config'
import { useOnline } from '@/lib/hooks/use-online'

type FeedbackType = 'feedback' | 'feature-request' | 'bug'

export function FeedbackDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { user } = useAuth()
  const online = useOnline()
  const [type, setType] = useState<FeedbackType>('feedback')
  const [name, setName] = useState<string | null>(null)
  const [email, setEmail] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)

  const effectiveName = name ?? user?.name ?? ''
  const effectiveEmail = email ?? user?.email ?? ''

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!message.trim()) return
    setSending(true)
    try {
      const body = new FormData()
      body.append('access_key', FEEDBACK_ACCESS_KEY)
      body.append('subject', `Timely ${type === 'bug' ? 'bug report' : type === 'feature-request' ? 'feature request' : 'feedback'}`)
      body.append('name', effectiveName || 'Anonymous')
      body.append('email', effectiveEmail)
      body.append('type', type)
      body.append('message', message.trim())
      body.append('app_version', APP_VERSION)
      const response = await fetch('https://api.web3forms.com/submit', { method: 'POST', body })
      const result = (await response.json().catch(() => ({}))) as { success?: boolean; message?: string }
      if (!response.ok || !result.success) throw new Error(result.message || 'The form service did not accept the message.')
      toast.success('Thanks for the feedback', { description: 'It goes straight to the maker of Timely.' })
      setMessage('')
      onOpenChange(false)
    } catch (error) {
      toast.error('Could not send feedback', {
        description: error instanceof Error ? error.message : 'Please try again in a moment.',
      })
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Send feedback"
      description="Ideas, bugs, or anything that would make Timely more useful."
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="feedback-form" loading={sending} disabled={!online || !message.trim()}>
            <Send />
            Send
          </Button>
        </>
      }
    >
      <form id="feedback-form" onSubmit={submit} className="grid grid-cols-1 gap-4">
        <SegmentedControl
          ariaLabel="Feedback type"
          value={type}
          onChange={setType}
          stretch
          options={[
            { value: 'feedback', label: 'Feedback', icon: <MessageSquare /> },
            { value: 'feature-request', label: 'Idea', icon: <Lightbulb /> },
            { value: 'bug', label: 'Bug', icon: <Bug /> },
          ]}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="feedback-name">
            <Input
              id="feedback-name"
              value={effectiveName}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              placeholder="Your name"
            />
          </Field>
          <Field label="Email" htmlFor="feedback-email" hint="Optional, for a reply">
            <Input
              id="feedback-email"
              type="email"
              value={effectiveEmail}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              placeholder="you@example.com"
            />
          </Field>
        </div>
        <Field label="Message" htmlFor="feedback-message">
          <Textarea
            id="feedback-message"
            data-autofocus
            required
            rows={5}
            maxLength={4000}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder={
              type === 'bug'
                ? 'What happened, and what did you expect?'
                : type === 'feature-request'
                  ? 'What would you like Timely to do?'
                  : 'What’s on your mind?'
            }
          />
        </Field>
        {!online ? (
          <p className="text-[13px] text-amber-700 dark:text-amber-300">You’re offline. Connect to send feedback.</p>
        ) : (
          <p className="text-[13px] text-muted-foreground">
            Timely is open source. You can also{' '}
            <a href={`${GITHUB_URL}/issues`} target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-4">
              open an issue on GitHub
            </a>
            .
          </p>
        )}
      </form>
    </Dialog>
  )
}
