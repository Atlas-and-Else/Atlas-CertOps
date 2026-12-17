import { BookOpen, CheckCircle2, ExternalLink, Plus, Search } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../components/EmptyState'
import { Modal } from '../components/Modal'
import { PageHeader } from '../components/PageHeader'
import { StatusBadge } from '../components/StatusBadge'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { formatDate } from '../lib/domain'
import { auditLogCsv, downloadCsv } from '../lib/export'
import { useAppPath } from '../lib/routes'
import type { Runbook } from '../types'

export function Deployments() {
  const data = useData()
  const { path } = useAppPath()
  const [showAdd, setShowAdd] = useState(false)
  const [query, setQuery] = useState('')
  const deployments = data.deployments.filter((deployment) =>
    `${deployment.name} ${deployment.hostname} ${deployment.type}`.toLowerCase().includes(query.toLowerCase()),
  )
  return (
    <>
      <PageHeader
        eyebrow="Deployment estate"
        title="Deployment targets"
        description={`${data.deployments.length} known destinations across appliances, clusters, and external systems.`}
        actions={
          <button
            className="button primary"
            onClick={() => setShowAdd(true)}
            disabled={data.certificates.length === 0}
            title={
              data.certificates.length === 0 ? 'Add a certificate before creating a deployment target.' : undefined
            }
          >
            <Plus size={16} /> Add target
          </button>
        }
      />
      <div className="toolbar">
        <label className="search">
          <Search size={17} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search target or hostname…"
          />
        </label>
        <span className="result-count">{deployments.length} results</span>
      </div>
      {data.deployments.length === 0 ? (
        <EmptyState
          title="No deployment targets configured"
          description="Add a certificate first, then record every system where it is deployed."
        />
      ) : deployments.length === 0 ? (
        <EmptyState title="No deployment targets match" description="Try a different target, hostname, or type." />
      ) : (
        <div className="table-card">
          <div className="data-table deployment-table">
            <div className="table-head">
              <span>Target</span>
              <span>Certificate</span>
              <span>Method</span>
              <span>Owner</span>
              <span>Last deployment</span>
              <span>Status</span>
            </div>
            {deployments.map((deployment) => (
              <Link className="table-row" to={path(`/deployments/${deployment.id}`)} key={deployment.id}>
                <span className="primary-cell">
                  <strong>{deployment.name}</strong>
                  <small>
                    {deployment.type} · {deployment.hostname}
                  </small>
                </span>
                <span>
                  <strong>
                    {data.certificates.find((certificate) => certificate.id === deployment.certificateId)?.commonName}
                  </strong>
                  <small>{deployment.environment}</small>
                </span>
                <span>
                  <strong>{deployment.method}</strong>
                  <small>{deployment.automationStatus}</small>
                </span>
                <span>
                  <strong>{deployment.owner}</strong>
                  {deployment.vendor && <small>{deployment.vendor}</small>}
                </span>
                <span>
                  <strong>{deployment.lastDeployment ? formatDate(deployment.lastDeployment) : 'Never'}</strong>
                  <small>{deployment.maintenanceWindow}</small>
                </span>
                <span>
                  <StatusBadge>{deployment.status}</StatusBadge>
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
      {showAdd && <AddDeployment onClose={() => setShowAdd(false)} />}
    </>
  )
}

function AddDeployment({ onClose }: { onClose(): void }) {
  const data = useData()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await data.addDeployment({
        certificateId: String(form.get('certificateId')),
        name: String(form.get('name')).trim(),
        type: String(form.get('type')),
        hostname: String(form.get('hostname')).trim(),
        method: String(form.get('method')),
        vendor: String(form.get('vendor')).trim(),
        maintenanceWindow: String(form.get('maintenanceWindow')).trim(),
        validationMethod: String(form.get('validationMethod')),
      })
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create deployment target.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="Add deployment target" onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <label className="full">
          Certificate
          <select name="certificateId" required>
            {data.certificates.map((certificate) => (
              <option value={certificate.id} key={certificate.id}>
                {certificate.commonName} · {certificate.environment}
              </option>
            ))}
          </select>
        </label>
        <label>
          Name
          <input name="name" required />
        </label>
        <label>
          Target type
          <select name="type">
            <option>Nginx</option>
            <option>F5</option>
            <option>Citrix ADC</option>
            <option>Palo Alto</option>
            <option>Kubernetes ingress</option>
            <option>Java keystore</option>
            <option>Vendor-managed appliance</option>
            <option>Other</option>
          </select>
        </label>
        <label className="full">
          Hostname or reference
          <input name="hostname" required />
        </label>
        <label>
          Deployment method
          <select name="method">
            <option value="manual">Manual</option>
            <option value="automated">Automated</option>
            <option value="vendor_assisted">Vendor Assisted</option>
            <option value="external_system">External System</option>
          </select>
        </label>
        <label>
          Validation method
          <select name="validationMethod">
            <option>Automatic TLS</option>
            <option>Manual</option>
          </select>
        </label>
        <label>
          Vendor
          <input name="vendor" />
        </label>
        <label>
          Maintenance window
          <input name="maintenanceWindow" />
        </label>
        {error && <p className="form-error full">{error}</p>}
        <div className="form-actions full">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? 'Adding…' : 'Add target'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function Runbooks() {
  const data = useData()
  const [showAdd, setShowAdd] = useState(false)
  const [selected, setSelected] = useState<Runbook | null>(null)
  return (
    <>
      <PageHeader
        eyebrow="Operating procedures"
        title="Runbooks"
        description="Repeatable, target-specific deployment knowledge for safe handoffs."
        actions={
          <button
            className="button primary"
            onClick={() => setShowAdd(true)}
            disabled={data.deployments.length === 0}
            title={data.deployments.length === 0 ? 'Add a deployment target before creating a runbook.' : undefined}
          >
            <Plus size={16} /> New runbook
          </button>
        }
      />
      {data.runbooks.length === 0 ? (
        <EmptyState
          title="No runbooks"
          description="Add a deployment target, then capture its ordered replacement and validation procedure."
        />
      ) : (
        <div className="runbook-grid">
          {data.runbooks.map((book) => (
            <article className="runbook-card" key={book.id}>
              <div className="runbook-icon">
                <BookOpen />
              </div>
              <div>
                <h2>{book.title}</h2>
                <p>{book.description}</p>
              </div>
              <div className="runbook-meta">
                <span>{book.steps.length} steps</span>
                <span>{book.warnings.length} warnings</span>
              </div>
              <ol>
                {book.steps.slice(0, 3).map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <button className="button secondary" onClick={() => setSelected(book)}>
                Open runbook <ExternalLink size={14} />
              </button>
            </article>
          ))}
        </div>
      )}
      {showAdd && <AddRunbook onClose={() => setShowAdd(false)} />}
      {selected && (
        <Modal title={selected.title} onClose={() => setSelected(null)}>
          <div className="runbook-detail">
            <p>{selected.description}</p>
            <h3>Ordered steps</h3>
            <ol>
              {selected.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {selected.warnings.length > 0 && (
              <>
                <h3>Warnings</h3>
                <ul>
                  {selected.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </>
            )}
            <h3>Expected validation</h3>
            <p>{selected.expectedValidation}</p>
            <div className="form-actions">
              <button className="button primary" onClick={() => setSelected(null)}>
                Done
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

function AddRunbook({ onClose }: { onClose(): void }) {
  const data = useData()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await data.addRunbook({
        deploymentId: String(form.get('deploymentId')),
        title: String(form.get('title')).trim(),
        description: String(form.get('description')).trim(),
        steps: String(form.get('steps'))
          .split('\n')
          .map((value) => value.trim())
          .filter(Boolean),
        warnings: String(form.get('warnings'))
          .split('\n')
          .map((value) => value.trim())
          .filter(Boolean),
        expectedValidation: String(form.get('expectedValidation')).trim(),
      })
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create runbook.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="Create deployment runbook" onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <label className="full">
          Deployment target
          <select name="deploymentId">
            {data.deployments.map((deployment) => (
              <option value={deployment.id} key={deployment.id}>
                {deployment.name}
              </option>
            ))}
          </select>
        </label>
        <label className="full">
          Title
          <input name="title" required />
        </label>
        <label className="full">
          Description
          <textarea name="description" rows={2} />
        </label>
        <label className="full">
          Ordered steps (one per line)
          <textarea name="steps" required rows={6} />
        </label>
        <label className="full">
          Warnings (one per line)
          <textarea name="warnings" rows={3} />
        </label>
        <label className="full">
          Expected validation
          <input name="expectedValidation" required />
        </label>
        {error && <p className="form-error full">{error}</p>}
        <div className="form-actions full">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? 'Creating…' : 'Create runbook'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function ActivityPage() {
  const data = useData()
  return (
    <>
      <PageHeader
        eyebrow="Audit history"
        title="Operational activity"
        description="Append-oriented history of important lifecycle actions."
        actions={
          <button
            className="button secondary"
            disabled={data.auditEvents.length === 0}
            onClick={() => downloadCsv('atlas-audit-log.csv', auditLogCsv(data.auditEvents))}
          >
            Export audit log
          </button>
        }
      />
      {data.auditEvents.length === 0 ? (
        <EmptyState
          title="No activity recorded"
          description="Important production changes will appear here as append-only audit events."
        />
      ) : (
        <section className="panel">
          <div className="audit-list">
            {data.auditEvents.map((event) => (
              <div className="audit-row" key={event.id}>
                <span className={`audit-icon ${event.action.includes('failed') ? 'danger' : ''}`}>
                  <CheckCircle2 size={15} />
                </span>
                <div className="grow">
                  <strong>{event.action.replaceAll('.', ' ')}</strong>
                  <p>{event.metadata}</p>
                  <small>
                    {event.entityType} · {event.entityId}
                  </small>
                </div>
                <div>
                  <strong>{event.actor}</strong>
                  <time>{formatDate(event.timestamp)}</time>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

export function SettingsPage() {
  const data = useData()
  const auth = useAuth()
  const organizationName =
    data.mode === 'demo'
      ? 'Acme Managed Services (fictional)'
      : (auth.membership?.organization.name ?? 'Production organization')
  return (
    <>
      <PageHeader
        eyebrow="Organization"
        title="Settings"
        description="Review organization identity, lifecycle defaults, product limits, and security posture."
      />
      <div className="settings-grid">
        <section className="panel">
          <h2>Organization profile</h2>
          <label>
            Organization name
            <input value={organizationName} readOnly aria-readonly="true" />
          </label>
          <label>
            Default timezone
            <input value="Browser local timezone" readOnly aria-readonly="true" />
          </label>
          <p className="muted">
            Organization profile editing is read-only during private beta. Contact an Owner or beta support for changes.
          </p>
        </section>
        <section className="panel">
          <h2>Expiration policy</h2>
          <label>
            Expiring soon threshold
            <input type="number" value="30" readOnly aria-readonly="true" />
          </label>
          <label>
            Critical threshold
            <input type="number" value="7" readOnly aria-readonly="true" />
          </label>
          <p className="muted">
            V1 uses the documented 30-day and 7-day defaults. Organization-specific policy editing is planned after
            beta.
          </p>
        </section>
        <section className="panel">
          <h2>Plan usage</h2>
          <div className="plan-label">
            <span>Atlas CertOps</span>
            <strong>{data.certificates.length} certificates</strong>
          </div>
          <p className="muted">One plan with every feature.</p>
        </section>
        {data.mode === 'production' && auth.membership?.role === 'owner' && <InviteTeammate />}
        <section className="panel">
          <h2>Security posture</h2>
          <ul className="check-list">
            <li>
              <CheckCircle2 /> Row Level Security enabled
            </li>
            <li>
              <CheckCircle2 /> Role-aware database policies
            </li>
            <li>
              <CheckCircle2 /> No private-key fields
            </li>
            <li>
              <CheckCircle2 /> Append-oriented audit events
            </li>
          </ul>
        </section>
      </div>
    </>
  )
}

function InviteTeammate() {
  const data = useData()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const email = String(form.get('email')).trim()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await data.inviteMember(email, String(form.get('role')) as 'admin' | 'operator' | 'viewer')
      setMessage(`Invitation sent to ${email}.`)
      formElement.reset()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to send the invitation.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="panel">
      <h2>Team</h2>
      <p className="muted">
        Invite a teammate by email. They choose a password from the invite link and join this workspace.
      </p>
      <form className="invite-form" onSubmit={submit}>
        <label>
          Email
          <input name="email" type="email" required autoComplete="off" />
        </label>
        <label>
          Role
          <select name="role" defaultValue="operator">
            <option value="admin">Admin</option>
            <option value="operator">Operator</option>
            <option value="viewer">Viewer</option>
          </select>
        </label>
        <button className="button primary" disabled={busy}>
          {busy ? 'Sending…' : 'Send invite'}
        </button>
      </form>
      {message && <p className="form-success">{message}</p>}
      {error && <p className="form-error">{error}</p>}
    </section>
  )
}
