import type { SupabaseClient } from '@supabase/supabase-js'
import type { ImportedCertificateRow } from '../lib/importCsv'
import type {
  AtlasData,
  AuditEvent,
  Certificate,
  Customer,
  Deployment,
  Environment,
  Notification,
  RenewalTask,
  RenewalWorkflow,
  Role,
  Runbook,
  ValidationCheck,
} from '../types'

type Row = Record<string, unknown>
const text = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback)
const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : [])
const title = (value: unknown) =>
  text(value)
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
const rows = (value: unknown) => (Array.isArray(value) ? value : []) as Row[]

export class SupabaseDataRepository {
  constructor(
    private readonly client: SupabaseClient,
    private readonly organizationId: string,
    private readonly actorId: string,
  ) {}

  async load(): Promise<AtlasData> {
    const tables = [
      'customers',
      'environments',
      'certificates',
      'certificate_deployments',
      'renewal_workflows',
      'renewal_tasks',
      'runbooks',
      'validation_checks',
      'audit_events',
      'notifications',
    ] as const
    const results = await Promise.all(
      tables.map((table) => this.client.from(table).select('*').eq('organization_id', this.organizationId)),
    )
    const failure = results.find((result) => result.error)?.error
    if (failure) throw new Error(`Unable to load production workspace: ${failure.message}`)
    const members = await this.client
      .from('organization_members')
      .select('user_id, display_name')
      .eq('organization_id', this.organizationId)
    if (members.error) throw new Error(`Unable to load production workspace: ${members.error.message}`)
    const names = new Map(rows(members.data).map((row) => [text(row.user_id), text(row.display_name, 'Team member')]))
    const person = (userId: unknown, fallback = 'Unassigned') =>
      userId ? (userId === this.actorId ? 'You' : (names.get(text(userId)) ?? 'Former member')) : fallback
    const [
      customerRows,
      environmentRows,
      certificateRows,
      deploymentRows,
      workflowRows,
      taskRows,
      runbookRows,
      validationRows,
      auditRows,
      notificationRows,
    ] = results.map((result) => rows(result.data))
    const environments: Environment[] = environmentRows.map((row) => ({
      id: text(row.id),
      customerId: text(row.customer_id),
      name: text(row.name),
      kind: text(row.kind, 'custom'),
    }))
    const customers: Customer[] = customerRows.map((row) => ({
      id: text(row.id),
      name: text(row.name),
      slug: text(row.slug),
      industry: text(row.industry),
      environments: environments
        .filter((environment) => environment.customerId === row.id)
        .map((environment) => environment.name),
    }))
    const certificates: Certificate[] = certificateRows.map((row) => ({
      id: text(row.id),
      customerId: text(row.customer_id),
      environment: environments.find((environment) => environment.id === row.environment_id)?.name ?? 'Unassigned',
      commonName: text(row.common_name),
      sanNames: list(row.san_names),
      serialNumber: text(row.serial_number),
      issuer: text(row.issuer),
      certificateAuthority: text(row.certificate_authority),
      notBefore: text(row.not_before, text(row.created_at)),
      expiresAt: text(row.expires_at),
      fingerprint: text(row.fingerprint),
      renewalMethod: text(row.renewal_method, 'Manual'),
      owner: text(row.owner_team, person(row.owner_user_id)),
      ownerTeam: text(row.owner_team),
      notes: text(row.notes),
      statusOverride: row.status_override ? (title(row.status_override) as Certificate['statusOverride']) : undefined,
    }))
    const deployments: Deployment[] = deploymentRows.map((row) => ({
      id: text(row.id),
      certificateId: text(row.certificate_id),
      name: text(row.name),
      type: text(row.target_type),
      hostname: text(row.hostname_or_reference),
      environment: environments.find((environment) => environment.id === row.environment_id)?.name ?? 'Unassigned',
      method: title(row.deployment_method) as Deployment['method'],
      owner: text(row.owner_team, person(row.owner_user_id)),
      vendor: text(row.vendor) || undefined,
      vendorContact: text(row.vendor_contact) || undefined,
      maintenanceWindow: text(row.maintenance_window),
      automationStatus: text(row.automation_status),
      validationMethod: text(row.validation_method),
      lastDeployment: text(row.last_deployment_at) || undefined,
      lastValidation: text(row.last_validation_at) || undefined,
      status: title(row.status) as Deployment['status'],
      dependencies: list(row.dependencies),
      runbookId: text(row.runbook_id) || undefined,
    }))
    const workflows: RenewalWorkflow[] = workflowRows.map((row) => ({
      id: text(row.id),
      certificateId: text(row.certificate_id),
      status: title(row.status) as RenewalWorkflow['status'],
      startedAt: text(row.started_at, text(row.created_at)),
      dueDate: text(row.due_date, text(row.created_at)),
      owner: person(row.owner_user_id),
      taskIds: taskRows.filter((task) => task.workflow_id === row.id).map((task) => text(task.id)),
    }))
    const tasks: RenewalTask[] = taskRows.map((row) => ({
      id: text(row.id),
      workflowId: text(row.workflow_id),
      deploymentId: text(row.deployment_id) || undefined,
      title: text(row.title),
      type: title(row.task_type) as RenewalTask['type'],
      owner: person(row.owner_user_id),
      status: title(row.status) as RenewalTask['status'],
      method: title(row.method) as RenewalTask['method'],
      instructions: text(row.instructions),
      dependencies: list(row.dependency_task_ids),
      dueDate: text(row.due_date, text(row.created_at)),
      completedAt: text(row.completed_at) || undefined,
      validationResult: row.validation_result
        ? (title(row.validation_result) as RenewalTask['validationResult'])
        : undefined,
      vendor: text(row.vendor) || undefined,
      ticketNumber: text(row.ticket_number) || undefined,
    }))
    const runbooks: Runbook[] = runbookRows.map((row) => ({
      id: text(row.id),
      deploymentId: deployments.find((deployment) => deployment.runbookId === row.id)?.id ?? '',
      title: text(row.title),
      description: text(row.description),
      steps: list(row.steps),
      warnings: list(row.warnings),
      expectedValidation: text(row.expected_validation),
    }))
    const validations: ValidationCheck[] = validationRows.map((row) => ({
      id: text(row.id),
      certificateId: text(row.certificate_id),
      deploymentId: text(row.deployment_id),
      type: text(row.check_type) === 'manual' ? 'Manual' : 'Automatic TLS',
      expected: JSON.stringify(row.expected_result ?? {}),
      actual: JSON.stringify(row.actual_result ?? {}),
      checkedAt: text(row.checked_at),
      success: Boolean(row.success),
    }))
    const auditEvents: AuditEvent[] = auditRows
      .sort((a, b) => text(b.occurred_at).localeCompare(text(a.occurred_at)))
      .map((row) => ({
        id: text(row.id),
        action: text(row.action),
        entityType: text(row.entity_type),
        entityId: text(row.entity_id),
        actor: person(row.actor_user_id, 'System'),
        timestamp: text(row.occurred_at),
        metadata: typeof row.metadata === 'object' ? JSON.stringify(row.metadata) : text(row.metadata),
      }))
    const notifications: Notification[] = notificationRows
      .sort((a, b) => text(b.created_at).localeCompare(text(a.created_at)))
      .map((row) => ({
        id: text(row.id),
        title: text(row.title),
        message: text(row.message),
        severity: text(row.severity, 'info') as Notification['severity'],
        read: Boolean(row.read_at),
        createdAt: text(row.created_at),
      }))
    return {
      customers,
      environments,
      certificates,
      deployments,
      workflows,
      tasks,
      runbooks,
      validations,
      auditEvents,
      notifications,
    }
  }

  private async audit(action: string, entityType: string, entityId: string, metadata: Row) {
    const { error } = await this.client.from('audit_events').insert({
      organization_id: this.organizationId,
      actor_user_id: this.actorId,
      action,
      entity_type: entityType,
      entity_id: entityId,
      metadata,
    })
    if (error) throw error
  }
  async createCustomer(input: { name: string; industry: string }): Promise<void> {
    const slug = `${input.name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')}-${crypto.randomUUID().slice(0, 6)}`
    const { data, error } = await this.client
      .from('customers')
      .insert({ organization_id: this.organizationId, name: input.name, industry: input.industry, slug })
      .select('id')
      .single()
    if (error) throw error
    await this.audit('customer.created', 'customer', data.id, { name: input.name })
  }
  async createEnvironment(input: { customerId: string; name: string; kind: string }): Promise<void> {
    const { data, error } = await this.client
      .from('environments')
      .insert({
        organization_id: this.organizationId,
        customer_id: input.customerId,
        name: input.name,
        kind: input.kind,
      })
      .select('id')
      .single()
    if (error) throw error
    await this.audit('environment.created', 'environment', data.id, { name: input.name })
  }
  async updateCustomer(id: string, input: { name: string; industry: string }): Promise<void> {
    const { error } = await this.client
      .from('customers')
      .update({ name: input.name, industry: input.industry })
      .eq('organization_id', this.organizationId)
      .eq('id', id)
    if (error) throw error
    await this.audit('customer.updated', 'customer', id, { name: input.name })
  }
  async createCertificate(certificate: Certificate): Promise<void> {
    const environment = await this.client
      .from('environments')
      .select('id')
      .eq('organization_id', this.organizationId)
      .eq('customer_id', certificate.customerId)
      .eq('name', certificate.environment)
      .maybeSingle()
    if (environment.error) throw environment.error
    const { data, error } = await this.client
      .from('certificates')
      .insert({
        organization_id: this.organizationId,
        customer_id: certificate.customerId,
        environment_id: environment.data?.id ?? null,
        common_name: certificate.commonName,
        san_names: certificate.sanNames,
        serial_number: certificate.serialNumber,
        issuer: certificate.issuer,
        certificate_authority: certificate.certificateAuthority,
        not_before: certificate.notBefore,
        expires_at: certificate.expiresAt,
        fingerprint: certificate.fingerprint,
        renewal_method: certificate.renewalMethod,
        owner_team: certificate.ownerTeam,
        notes: certificate.notes,
      })
      .select('id')
      .single()
    if (error) throw error
    await this.audit('certificate.created', 'certificate', data.id, { common_name: certificate.commonName })
  }
  async createDeployment(input: {
    certificateId: string
    name: string
    type: string
    hostname: string
    method: string
    vendor: string
    maintenanceWindow: string
    validationMethod: string
  }): Promise<void> {
    const certificate = await this.client
      .from('certificates')
      .select('customer_id,environment_id')
      .eq('organization_id', this.organizationId)
      .eq('id', input.certificateId)
      .single()
    if (certificate.error) throw certificate.error
    const { data, error } = await this.client
      .from('certificate_deployments')
      .insert({
        organization_id: this.organizationId,
        certificate_id: input.certificateId,
        customer_id: certificate.data.customer_id,
        environment_id: certificate.data.environment_id,
        name: input.name,
        target_type: input.type,
        hostname_or_reference: input.hostname,
        deployment_method: input.method,
        owner_user_id: this.actorId,
        vendor: input.vendor || null,
        maintenance_window: input.maintenanceWindow,
        automation_status: input.method === 'automated' ? 'Automated' : 'Manual coordination',
        validation_method: input.validationMethod,
        status: 'pending',
      })
      .select('id')
      .single()
    if (error) throw error
    await this.audit('deployment.created', 'certificate_deployment', data.id, { name: input.name })
  }
  async createRunbook(input: {
    deploymentId: string
    title: string
    description: string
    steps: string[]
    warnings: string[]
    expectedValidation: string
  }): Promise<void> {
    const { data, error } = await this.client
      .from('runbooks')
      .insert({
        organization_id: this.organizationId,
        title: input.title,
        description: input.description,
        steps: input.steps,
        warnings: input.warnings,
        expected_validation: input.expectedValidation,
      })
      .select('id')
      .single()
    if (error) throw error
    const link = await this.client
      .from('certificate_deployments')
      .update({ runbook_id: data.id })
      .eq('organization_id', this.organizationId)
      .eq('id', input.deploymentId)
    if (link.error) throw link.error
    await this.audit('runbook.created', 'runbook', data.id, { title: input.title })
  }
  async updateCertificate(id: string, changes: Partial<Certificate>): Promise<void> {
    const payload: Row = {}
    if (changes.commonName !== undefined) payload.common_name = changes.commonName
    if (changes.sanNames !== undefined) payload.san_names = changes.sanNames
    if (changes.expiresAt !== undefined) payload.expires_at = changes.expiresAt
    if (changes.issuer !== undefined) payload.issuer = changes.issuer
    if (changes.notes !== undefined) payload.notes = changes.notes
    const { error } = await this.client
      .from('certificates')
      .update(payload)
      .eq('organization_id', this.organizationId)
      .eq('id', id)
    if (error) throw error
    await this.audit('certificate.updated', 'certificate', id, { fields: Object.keys(payload) })
  }
  async deleteRecord(
    table:
      | 'customers'
      | 'environments'
      | 'certificates'
      | 'certificate_deployments'
      | 'runbooks'
      | 'integration_configs',
    id: string,
  ): Promise<void> {
    const { error } = await this.client.from(table).delete().eq('organization_id', this.organizationId).eq('id', id)
    if (error) throw error
    await this.audit(`${table}.deleted`, table, id, {})
  }
  private async task(id: string) {
    const current = await this.client
      .from('renewal_tasks')
      .select('task_type,deployment_id,workflow_id,title')
      .eq('organization_id', this.organizationId)
      .eq('id', id)
      .single()
    if (current.error) throw current.error
    return current.data
  }
  /** Completes a deployment or vendor-handoff task. Validation tasks use recordValidation(). */
  async completeTask(id: string): Promise<void> {
    const current = await this.task(id)
    if (current.task_type === 'validation') throw new Error('Record a pass or fail result for validation tasks.')
    const { error } = await this.client
      .from('renewal_tasks')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('organization_id', this.organizationId)
      .eq('id', id)
    if (error) throw error
    await this.audit('task.completed', 'renewal_task', id, { title: current.title })
  }
  /** Records a validation outcome. A failed validation keeps the renewal open until it is retried and passes. */
  async recordValidation(id: string, passed: boolean): Promise<void> {
    const current = await this.task(id)
    if (current.task_type !== 'validation') throw new Error('Only validation tasks take a pass or fail result.')
    const workflow = await this.client
      .from('renewal_workflows')
      .select('certificate_id')
      .eq('organization_id', this.organizationId)
      .eq('id', current.workflow_id)
      .single()
    if (workflow.error) throw workflow.error
    const { error } = await this.client
      .from('renewal_tasks')
      .update(
        passed
          ? { status: 'completed', validation_result: 'passed', completed_at: new Date().toISOString() }
          : { status: 'failed', validation_result: 'failed' },
      )
      .eq('organization_id', this.organizationId)
      .eq('id', id)
    if (error) throw error
    const validation = await this.client.from('validation_checks').insert({
      organization_id: this.organizationId,
      certificate_id: workflow.data.certificate_id,
      deployment_id: current.deployment_id,
      check_type: 'manual',
      expected_result: { outcome: 'renewed certificate presented' },
      actual_result: { outcome: passed ? 'operator confirmed renewed certificate' : 'operator reported failure' },
      success: passed,
    })
    if (validation.error) throw validation.error
    await this.audit(passed ? 'validation.passed' : 'validation.failed', 'renewal_task', id, { title: current.title })
  }
  /** Closes a renewal and records the renewed certificate's details. The database refuses if any task is open. */
  async closeRenewal(
    workflowId: string,
    input: { expiresAt: string; serialNumber?: string; fingerprint?: string },
  ): Promise<void> {
    const { data, error } = await this.client.rpc('complete_renewal', {
      target_workflow: workflowId,
      new_expires_at: input.expiresAt,
      new_serial_number: input.serialNumber || null,
      new_fingerprint: input.fingerprint || null,
    })
    if (error) throw error
    if (data !== true) throw new Error('Every task must be complete and every validation must pass before closing.')
  }
  /** Imports certificates from a parsed CSV, creating customers and environments that do not exist yet. */
  async importCertificates(rowsToImport: ImportedCertificateRow[]): Promise<void> {
    const customers = await this.client.from('customers').select('id,name').eq('organization_id', this.organizationId)
    if (customers.error) throw customers.error
    const customerIds = new Map(rows(customers.data).map((row) => [text(row.name).toLowerCase(), text(row.id)]))
    for (const name of new Set(rowsToImport.map((row) => row.customerName))) {
      if (customerIds.has(name.toLowerCase())) continue
      const slug = `${name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')}-${crypto.randomUUID().slice(0, 6)}`
      const created = await this.client
        .from('customers')
        .insert({ organization_id: this.organizationId, name, slug })
        .select('id')
        .single()
      if (created.error) throw created.error
      customerIds.set(name.toLowerCase(), created.data.id)
    }
    const environments = await this.client
      .from('environments')
      .select('id,customer_id,name')
      .eq('organization_id', this.organizationId)
    if (environments.error) throw environments.error
    const environmentIds = new Map(
      rows(environments.data).map((row) => [`${text(row.customer_id)}|${text(row.name).toLowerCase()}`, text(row.id)]),
    )
    const payload = []
    for (const row of rowsToImport) {
      const customerId = customerIds.get(row.customerName.toLowerCase())!
      let environmentId: string | null = null
      if (row.environment) {
        const key = `${customerId}|${row.environment.toLowerCase()}`
        if (!environmentIds.has(key)) {
          const created = await this.client
            .from('environments')
            .insert({ organization_id: this.organizationId, customer_id: customerId, name: row.environment })
            .select('id')
            .single()
          if (created.error) throw created.error
          environmentIds.set(key, created.data.id)
        }
        environmentId = environmentIds.get(key)!
      }
      payload.push({
        organization_id: this.organizationId,
        customer_id: customerId,
        environment_id: environmentId,
        common_name: row.commonName,
        san_names: row.sanNames,
        issuer: row.issuer || null,
        certificate_authority: row.certificateAuthority || null,
        expires_at: row.expiresAt,
        owner_team: row.ownerTeam || null,
        renewal_method: row.renewalMethod,
        source: 'csv_import',
      })
    }
    const { error } = await this.client.from('certificates').insert(payload)
    if (error) throw error
    await this.audit('certificates.imported', 'organization', this.organizationId, { count: payload.length })
  }
  /** Owner-only. The invite-member Edge Function sends the email and creates the membership. */
  async inviteMember(email: string, role: Exclude<Role, 'owner'>): Promise<void> {
    const { data, error } = await this.client.functions.invoke('invite-member', {
      body: { organizationId: this.organizationId, email, role },
    })
    if (error) {
      const detail = await (error as { context?: Response }).context?.json?.().catch(() => null)
      throw new Error(detail?.error ?? error.message)
    }
    if (data?.error) throw new Error(String(data.error))
  }
  async retryTask(id: string): Promise<void> {
    const { error } = await this.client
      .from('renewal_tasks')
      .update({ status: 'in_progress', validation_result: null })
      .eq('organization_id', this.organizationId)
      .eq('id', id)
    if (error) throw error
    await this.audit('task.retried', 'renewal_task', id, {})
  }
  async markNotificationsRead(): Promise<void> {
    const { error } = await this.client
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('organization_id', this.organizationId)
      .is('read_at', null)
    if (error) throw error
  }
  async startRenewal(certificateId: string): Promise<void> {
    const { error } = await this.client.rpc('start_renewal', { target_certificate: certificateId })
    if (error) throw error
  }
}
