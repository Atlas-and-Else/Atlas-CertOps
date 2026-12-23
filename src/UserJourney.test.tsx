import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from './App'
import { AuthProvider } from './context/AuthContext'

const renderRoute = (route: string) => render(<MemoryRouter initialEntries={[route]}><AuthProvider><App /></AuthProvider></MemoryRouter>)
const click = (element: HTMLElement) => fireEvent.click(element)
const clickAsync = async (element: HTMLElement) => { await act(async () => {fireEvent.click(element)}) }
const change = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } })

describe('fictional user journeys', () => {
  it('guides a buyer to one specific renewal, displays all again, and filters the queue', async () => {
    renderRoute('/demo')
    const guide = await screen.findByRole('link', {name: /Resolve the failed validation/})
    expect(guide).toHaveAttribute('href','/demo/renewals#wf-3')
    click(guide)
    expect(await screen.findByRole('heading', {name:'citrix-stg.northstar-health.example'})).toBeInTheDocument()
    expect(document.querySelectorAll('.renewal-card')).toHaveLength(1)
    click(screen.getByRole('link',{name:'Show all renewals'}))
    expect(await screen.findByRole('textbox',{name:'Search renewals'})).toBeInTheDocument()
    expect(document.querySelectorAll('.renewal-card')).toHaveLength(3)
    change(screen.getByRole('textbox',{name:'Search renewals'}),'CITRIX-STG')
    expect(document.querySelectorAll('.renewal-card')).toHaveLength(1)
    change(screen.getByRole('combobox',{name:'Filter renewals'}),'Closed')
    expect(await screen.findByRole('heading',{name:'No matching renewals'})).toBeInTheDocument()
    change(screen.getByRole('combobox',{name:'Filter renewals'}),'Blocked or failed')
    expect(document.querySelectorAll('.renewal-card')).toHaveLength(1)
  })

  it('creates a customer and environment, then reflects the actual customer count', async () => {
    renderRoute('/demo/customers')
    click(await screen.findByRole('button', { name: 'Add customer' }))
    const modal = screen.getByRole('dialog')
    change(within(modal).getByLabelText('Customer name'), 'QA Fictional Customer')
    change(within(modal).getByLabelText('Industry'), 'Test')
    click(within(modal).getByRole('button', { name: 'Create customer' }))
    click(await screen.findByRole('link', {name: /QA Fictional Customer/}))
    click(await screen.findByRole('button', {name: 'Add environment'}))
    const environment = screen.getByRole('dialog')
    change(within(environment).getByLabelText('Environment name'), 'QA Staging')
    click(within(environment).getByRole('button', {name: 'Add environment'}))
    expect(await screen.findByText(/Test · 1 environments/)).toBeInTheDocument()
    click(screen.getByRole('link', {name: 'Dashboard'}))
    expect(await screen.findByText('Across 4 customers')).toBeInTheDocument()
  })
  it('creates inventory, finds a mixed-case SAN, edits metadata and preserves it across routes', async () => {
    renderRoute('/demo/certificates')
    click(await screen.findByRole('button', {name: 'Add certificate'}))
    const modal = screen.getByRole('dialog')
    change(within(modal).getByLabelText('Common name'), 'qa.example')
    change(within(modal).getByLabelText('Subject alternative names'), 'MixedCase.QA.example')
    change(within(modal).getByLabelText('Issuer'), 'QA Issuer')
    change(within(modal).getByLabelText('Certificate authority'), 'QA CA')
    change(within(modal).getByLabelText('Expiration date'), '2035-12-01T15:30')
    click(within(modal).getByRole('button', {name:'Add metadata'}))
    await screen.findByText('qa.example')
    change(screen.getByPlaceholderText('Search common name or SAN…'), 'mixedcase.qa.example')
    click(await screen.findByRole('link', {name: /qa.example/}))
    click(await screen.findByRole('button', {name:'Edit metadata'}))
    const edit = screen.getByRole('dialog')
    change(within(edit).getByLabelText('Notes'), 'Test note')
    click(within(edit).getByRole('button', {name:'Save changes'}))
    expect(await screen.findByRole('heading', {name:'qa.example'})).toBeInTheDocument()
  })
  it('creates a target and runbook, then opens a complete new renewal from the inventory', async () => {
    renderRoute('/demo/deployments')
    click(await screen.findByRole('button', { name: 'Add target' }))
    let modal = screen.getByRole('dialog')
    // Choose a fixture with no existing renewal.
    change(within(modal).getByLabelText('Certificate'), 'cert-3')
    change(within(modal).getByLabelText('Name', {exact:true}), 'QA edge test')
    change(within(modal).getByLabelText('Hostname or reference'), 'edge.qa.example')
    change(within(modal).getByLabelText('Validation method'), 'Manual')
    await clickAsync(within(modal).getByRole('button', {name:'Add target'}))
    const target = await screen.findByRole('link', {name:/QA edge test/})
    expect(target).toBeInTheDocument()
    click(screen.getByRole('link', {name:'Runbooks'}))
    click(await screen.findByRole('button', {name:'New runbook'}))
    modal = screen.getByRole('dialog')
    const select = within(modal).getByLabelText('Deployment target') as HTMLSelectElement
    const targetOption = within(select).getByRole('option', {name:'QA edge test'}) as HTMLOptionElement
    change(select, targetOption.value)
    change(within(modal).getByLabelText('Title'), 'QA deploy instructions')
    change(within(modal).getByLabelText('Ordered steps (one per line)'), 'Stage replacement\nConfirm chain')
    change(within(modal).getByLabelText('Expected validation'), 'Certificate matches')
    await clickAsync(within(modal).getByRole('button', {name:'Create runbook'}))
    const book = (await screen.findByRole('heading', {name:'QA deploy instructions'})).closest('article') as HTMLElement
    click(within(book).getByRole('button',{name:'Open runbook'}))
    expect(within(screen.getByRole('dialog')).getByText('Confirm chain')).toBeInTheDocument()
    click(within(screen.getByRole('dialog')).getByRole('button',{name:'Done'}))
    click(screen.getByRole('link',{name:'Certificates'}))
    click(await screen.findByRole('link',{name:/api.helio-commerce.example/}))
    await clickAsync(await screen.findByRole('button',{name:'Start renewal'}))
    expect(await screen.findByRole('button',{name:'Renewal active'})).toBeDisabled()
    click(screen.getByRole('link',{name:'Open renewal operations'}))
    await screen.findByRole('heading',{name:'Renewal operations'})
    const renewal = (await screen.findByRole('heading',{name:'api.helio-commerce.example'})).closest('.renewal-card') as HTMLElement
    const validations = within(renewal).getAllByRole('button',{name:'Passed'})
    validations.forEach((button)=> expect(button).toBeDisabled())
    for (const button of within(renewal).getAllByRole('button',{name:'Mark complete'})) await clickAsync(button)
    validations.forEach((button)=>expect(button).toBeEnabled())
    const failure = within(renewal).getAllByRole('button',{name:'Failed'})[0]
    await clickAsync(failure)
    expect(within(renewal).queryByRole('button',{name:'Close renewal'})).not.toBeInTheDocument()
    await clickAsync(within(renewal).getByRole('button',{name:'Retry'}))
    for (const button of within(renewal).getAllByRole('button',{name:'Passed'})) await clickAsync(button)
    const close = await within(renewal).findByRole('button',{name:'Close renewal'})
    const form = close.closest('form') as HTMLElement
    change(within(form).getByLabelText('New expiration (local time)'), '2035-12-01T15:30')
    await clickAsync(close)
    expect(within(renewal).getByText('Renewal complete')).toBeInTheDocument()
    click(screen.getByRole('link',{name:'Dashboard'}))
    click(await screen.findByRole('link',{name:'View all'}))
    expect((await screen.findAllByText(/Renewal completed/i)).length).toBeGreaterThan(0)
  })
  it('shows an ordinary form error instead of crashing when starting an existing renewal', async () => {
    renderRoute('/demo/renewals')
    click(await screen.findByRole('button', {name:'Start renewal'}))
    const modal = screen.getByRole('dialog')
    await clickAsync(within(modal).getByRole('button',{name:'Generate renewal tasks'}))
    expect(await within(modal).findByText('An active renewal already exists for this certificate.')).toBeInTheDocument()
  })
  it('previews CSV errors and creates customer/environment from the valid fixture', async () => {
    renderRoute('/demo/certificates')
    click(await screen.findByRole('button', {name:'Import CSV'}))
    const modal = screen.getByRole('dialog')
    const sample = 'Common name,Customer,Environment,Expires\nimport.qa.example,QA CSV Org,QA Stage,2035-12-01\n,QA CSV Org,QA Stage,2035-12-01'
    const file = new File([sample], 'qa-fixture.csv', {type:'text/csv'})
    Object.defineProperty(file, 'text', {value: async () => sample})
    fireEvent.change(within(modal).getByLabelText('CSV file'), {target:{files:[file]}})
    expect(await within(modal).findByText('1 certificate ready to import, 1 row(s) skipped')).toBeInTheDocument()
    expect(within(modal).getByText('Row 3: common name is empty.')).toBeInTheDocument()
    await clickAsync(within(modal).getByRole('button',{name:'Import 1'}))
    expect(await screen.findByText('import.qa.example')).toBeInTheDocument()
    click(screen.getByRole('link',{name:'Customers'}))
    const customer = await screen.findByRole('link',{name:/QA CSV Org/})
    expect(customer).toHaveTextContent('QA Stage')
  })
  it('marks demo notifications read and keeps that state while navigating', async () => {
    renderRoute('/demo')
    click(await screen.findByRole('button',{name:'Notifications, 2 unread'}))
    await clickAsync(screen.getByRole('button',{name:'Mark all read'}))
    expect(await screen.findByRole('button',{name:'Notifications'})).toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Mark all read'})).toBeDisabled()
    click(screen.getByRole('link',{name:'Customers'}))
    await screen.findByRole('heading',{name:'Customers'})
    expect(screen.getByRole('button',{name:'Notifications'})).toBeInTheDocument()
  })
  it('resumes a vendor-blocked task and keeps validation dependent on deployment', async () => {
    renderRoute('/demo/renewals')
    const vendorTask = (await screen.findByText('Request renewal from vendor', { exact:true, selector:'.task-row strong' })).closest('.task-row') as HTMLElement
    const validation = screen.getByText('Validate VPN gateway', {exact:true, selector:'.task-row strong'}).closest('.task-row') as HTMLElement
    expect(within(validation).getByRole('button',{name:'Passed'})).toBeDisabled()
    click(within(vendorTask).getByRole('button',{name:'Resume task'}))
    await clickAsync(await within(vendorTask).findByRole('button',{name:'Mark complete'}))
    expect(within(validation).getByRole('button',{name:'Passed'})).toBeEnabled()
  })
  it('retries failure, records actual evidence and closes a renewal only after a pass', async () => {
    renderRoute('/demo/renewals')
    const failedTask = (await screen.findByText('Validate Citrix endpoint', {exact:true, selector:'.task-row strong'})).closest('.task-row') as HTMLElement
    click(within(failedTask).getByRole('button', {name:'Retry'}))
    click(await within(failedTask).findByRole('button',{name:'Passed'}))
    const card = failedTask.closest('.renewal-card') as HTMLElement
    expect(within(card).getAllByText(/Verified — Closure Pending/i).length).toBeGreaterThan(0)
    click(within(card).getByRole('link',{name:'Open certificate'}))
    expect(await screen.findByText('Manual · Passed')).toBeInTheDocument()
    expect(screen.getByRole('button',{name:'Renewal active'})).toBeDisabled()
    click(screen.getByRole('link',{name:'Open renewal operations'}))
    const close = await screen.findByRole('button',{name:'Close renewal'})
    const form = close.closest('form') as HTMLElement
    change(within(form).getByLabelText('New expiration (local time)'), '2000-12-01T15:30')
    await clickAsync(close)
    expect(await within(form).findByText('The renewed certificate must expire in the future.')).toBeInTheDocument()
    change(within(form).getByLabelText('New expiration (local time)'), '2035-12-01T15:30')
    await clickAsync(close)
    expect(await screen.findByText('Renewal complete')).toBeInTheDocument()
  })
})

describe('public auth shell without credentials', () => {
  it.each([
    ['/login','Sign in to Atlas'],
    ['/signup','Create your Atlas workspace'],
    ['/forgot-password','Reset your password'],
    ['/reset-password','This link has expired'],
  ])('renders %s without production data', async (route, heading) => {
    renderRoute(route)
    expect(await screen.findByRole('heading',{name:heading})).toBeInTheDocument()
    expect(screen.queryByText('Acme Managed Services')).not.toBeInTheDocument()
  })
})
