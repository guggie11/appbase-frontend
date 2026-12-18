import { describe, it, expect } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { server } from './mocks/server'
import { AuditLogsPage } from '@/pages/audit-logs'
import { moduleLabel } from '@/pages/audit-logs/modules'

// #89: the Module filter was a hard-coded list that went stale -- Categories
// and Profile could not be chosen, and "permissions"/"audit" were offered but
// never written. It now lists what the backend says the audit table holds.

const BASES = ['http://localhost:8000/api/v1', 'http://localhost/api/v1', 'http://localhost:3000/api/v1']

function mockApi(modules: string[], seen: string[] = []) {
  server.use(
    ...BASES.flatMap((base) => [
      http.get(`${base}/audit-logs/modules`, () =>
        HttpResponse.json({ data: modules, message: 'Berhasil' }),
      ),
      http.get(`${base}/audit-logs`, ({ request }) => {
        seen.push(new URL(request.url).searchParams.get('module') ?? '')
        return HttpResponse.json({ data: [], total: 0, page: 1, per_page: 20, message: 'Berhasil' })
      }),
    ]),
  )
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <AuditLogsPage />
    </QueryClientProvider>,
  )
}

async function moduleSelect() {
  // By its label: "Module" is also a table column header.
  return screen.findByRole('combobox', { name: 'Module' })
}

describe('Audit Logs module filter', () => {
  it('offers exactly the modules the backend reports, after "All modules"', async () => {
    mockApi(['auth', 'categories', 'category-groups', 'profile'])
    renderPage()
    const select = await moduleSelect()
    await screen.findByRole('option', { name: 'Category groups' })

    const options = within(select).getAllByRole('option')
    expect(options.map((o) => (o as HTMLOptionElement).value)).toEqual([
      '', 'auth', 'categories', 'category-groups', 'profile',
    ])
    expect(options[0]).toHaveTextContent('All modules')
  })

  it('never offers a module that was not reported', async () => {
    mockApi(['users'])
    renderPage()
    await screen.findByRole('option', { name: 'Users' })
    expect(screen.queryByRole('option', { name: /permissions/i })).toBeNull()
    expect(screen.queryByRole('option', { name: /^audit$/i })).toBeNull()
  })

  it('filters the log by the chosen module value, not its label', async () => {
    const seen: string[] = []
    mockApi(['category-groups'], seen)
    renderPage()
    const select = await moduleSelect()
    await screen.findByRole('option', { name: 'Category groups' })

    await userEvent.selectOptions(select, 'category-groups')

    await screen.findByDisplayValue('Category groups')
    expect(seen).toContain('category-groups')
  })
})

describe('Audit Logs module filter, when the list changes under it', () => {
  it('keeps showing the chosen module after it drops out of the list', async () => {
    // Otherwise the select reads "All modules" while the table is still
    // filtered by the old module: the screen and the data disagree.
    let modules = ['roles', 'users']
    server.use(
      ...BASES.flatMap((base) => [
        http.get(`${base}/audit-logs/modules`, () =>
          HttpResponse.json({ data: modules, message: 'Berhasil' }),
        ),
        http.get(`${base}/audit-logs`, () =>
          HttpResponse.json({ data: [], total: 0, page: 1, per_page: 20, message: 'Berhasil' }),
        ),
      ]),
    )
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <AuditLogsPage />
      </QueryClientProvider>,
    )
    const select = await moduleSelect()
    await screen.findByRole('option', { name: 'Roles' })
    await userEvent.selectOptions(select, 'roles')

    modules = ['users']
    await qc.refetchQueries({ queryKey: ['audit-logs', 'modules'] })
    // The refetch really landed: "Users" is now the only reported module.
    await waitFor(() =>
      expect(qc.getQueryData(['audit-logs', 'modules'])).toEqual(['users']),
    )

    expect((select as HTMLSelectElement).value).toBe('roles')
    expect(select).toHaveDisplayValue('Roles')
  })
})

describe('moduleLabel', () => {
  it('turns a module value into a readable label', () => {
    expect(moduleLabel('category-groups')).toBe('Category groups')
    expect(moduleLabel('auth')).toBe('Auth')
    expect(moduleLabel('purchase_orders')).toBe('Purchase orders')
  })
})
