import { useState, type FormEvent } from 'react'
import { useData } from '../context/DataContext'
import { canCompleteRenewal } from '../lib/domain'
import type { RenewalTask, RenewalWorkflow } from '../types'

/** Inline actions for one renewal task: complete, pass/fail a validation, or retry. */
export function TaskActions({ task }: { task: RenewalTask }) {
  const data = useData()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const blocked = task.dependencies.some(
    (dependency) => data.tasks.find((item) => item.id === dependency)?.status !== 'Completed',
  )
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Action failed.')
    } finally {
      setBusy(false)
    }
  }
  const open = ['Pending', 'In Progress'].includes(task.status)
  return (
    <span className="task-actions">
      {open && task.type === 'Validation' && (
        <>
          <button
            className="button tiny"
            disabled={busy || blocked}
            title={blocked ? 'Complete the deployment first.' : undefined}
            onClick={() => void run(() => data.recordValidation(task.id, true))}
          >
            Passed
          </button>
          <button
            className="button tiny secondary"
            disabled={busy || blocked}
            onClick={() => void run(() => data.recordValidation(task.id, false))}
          >
            Failed
          </button>
        </>
      )}
      {open && task.type !== 'Validation' && (
        <button
          className="button tiny"
          disabled={busy || blocked}
          title={blocked ? 'Complete the tasks this one depends on first.' : undefined}
          onClick={() => void run(() => data.completeTask(task.id))}
        >
          Mark complete
        </button>
      )}
      {['Failed', 'Blocked'].includes(task.status) && (
        <button className="button tiny" disabled={busy || blocked} onClick={() => void run(() => data.retryTask(task.id))}>
          {task.status === 'Blocked' ? 'Resume task' : 'Retry'}
        </button>
      )}
      {error && <small className="form-error">{error}</small>}
    </span>
  )
}

/** Inline close-out: shown once every task is done. Records the renewed certificate's expiry. */
export function CloseRenewal({ workflow, tasks }: { workflow: RenewalWorkflow; tasks: RenewalTask[] }) {
  const data = useData()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (workflow.status === 'Completed' || !canCompleteRenewal(tasks)) return null
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const expires = new Date(String(form.get('expiresAt')))
    if (Number.isNaN(expires.getTime())) return setError('Enter the renewed certificate’s expiration date.')
    if (expires.getTime() <= Date.now()) return setError('The renewed certificate must expire in the future.')
    setBusy(true)
    setError('')
    try {
      await data.closeRenewal(workflow.id, {
        expiresAt: expires.toISOString(),
        serialNumber: String(form.get('serialNumber') ?? '').trim(),
        fingerprint: String(form.get('fingerprint') ?? '').trim(),
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to close the renewal.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="close-renewal" onSubmit={submit}>
      <strong>All tasks are done. Record the renewed certificate to close this renewal.</strong>
      <label>
        New expiration (local time)
        <input name="expiresAt" type="datetime-local" required />
      </label>
      <label>
        Serial number <small>optional</small>
        <input name="serialNumber" autoComplete="off" />
      </label>
      <label>
        Fingerprint <small>optional</small>
        <input name="fingerprint" autoComplete="off" />
      </label>
      <button className="button primary" disabled={busy}>
        {busy ? 'Closing…' : 'Close renewal'}
      </button>
      {error && <p className="form-error">{error}</p>}
    </form>
  )
}
