import { ReceiptSeries } from '../../../../shared/enums/index.js';
import { supabase } from './supabaseClient.js';
import { Timeline } from '../../../domain/entities/Timeline.js';
import { IRepository } from '../../../domain/repositories/IRepository.js';

const TABLE = 'timelines';

// Maps database row (snake_case) to Domain Entity (camelCase)
function rowToEntity(row) {
  if (!row) return null;
  const isSystemDefault = Boolean(row.is_system_default);
  const canDelete = isSystemDefault ? false : (row.can_delete !== null && row.can_delete !== undefined ? Boolean(row.can_delete) : true);
  return new Timeline({
    id: row.id,
    timeboardId: row.timeboard_id,
    name: row.name,
    type: row.type,
    color: row.color,
    description: row.description,
    isSystemDefault,
    canDelete,
    startDate: row.start_date,
    endDate: row.end_date,
    status: row.status,
    aggregation: row.aggregation || row.periodicity,
    periodicity: row.periodicity || row.aggregation,
    initialValue: row.initial_value !== null && row.initial_value !== undefined ? Number(row.initial_value) : 0,
    // Next receipt numbers: money that comes in and (migration 0024) money that goes out
    contYear: row.cont_year !== null && row.cont_year !== undefined ? Number(row.cont_year) : null,
    contYearOut: row.cont_year_out ?? null,
    tenantId: row.tenant_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });
}

// Maps Domain Entity (camelCase) to database columns (snake_case)
function entityToRow(data) {
  const row = {};
  if (data.id !== undefined) row.id = data.id;
  if (data.timeboardId !== undefined) row.timeboard_id = data.timeboardId;
  if (data.timeboard_id !== undefined) row.timeboard_id = data.timeboard_id;
  if (data.name !== undefined) row.name = data.name;
  if (data.type !== undefined) row.type = data.type;
  if (data.color !== undefined) row.color = data.color;
  if (data.description !== undefined) row.description = data.description;
  if (data.isSystemDefault !== undefined) row.is_system_default = Boolean(data.isSystemDefault);
  if (data.canDelete !== undefined) row.can_delete = Boolean(data.canDelete);

  const rawInitVal = data.initialValue !== undefined ? data.initialValue : data.initial_value;
  if (rawInitVal !== undefined && rawInitVal !== null && rawInitVal !== '') {
    row.initial_value = Number(rawInitVal) || 0;
  }

  const rawStart = data.startDate !== undefined ? data.startDate : data.start_date;
  if (rawStart && typeof rawStart === 'string' && rawStart.trim() !== '') {
    row.start_date = rawStart.length === 7 ? `${rawStart}-01` : rawStart;
  } else if (rawStart !== undefined) {
    row.start_date = null;
  }

  const rawEnd = data.endDate !== undefined ? data.endDate : data.end_date;
  if (rawEnd && typeof rawEnd === 'string' && rawEnd.trim() !== '') {
    row.end_date = rawEnd.length === 7 ? `${rawEnd}-01` : rawEnd;
  } else if (rawEnd !== undefined) {
    row.end_date = null;
  }

  if (data.status !== undefined) row.status = data.status;
  if (data.aggregation !== undefined || data.periodicity !== undefined) {
    row.aggregation = data.aggregation || data.periodicity || 'monthly';
  }
  if (data.contYear !== undefined) row.cont_year = data.contYear !== null && data.contYear !== '' ? Number(data.contYear) : null;
  if (data.cont_year !== undefined) row.cont_year = data.cont_year !== null && data.cont_year !== '' ? Number(data.cont_year) : null;
  if (data.tenantId !== undefined || data.tenant_id !== undefined) {
    row.tenant_id = data.tenantId || data.tenant_id;
  }
  return row;
}

export class SupabaseTimelineRepository extends IRepository {
  /** Next receipt number of one of the series of a timeline; nothing else of it changes. */
  async setReceiptCounter(id, series, number) {
    const column = series === ReceiptSeries.OUTFLOW ? 'cont_year_out' : 'cont_year';
    const { error } = await supabase.from(TABLE).update({ [column]: number }).eq('id', id);
    if (error) throw new Error(`Supabase setReceiptCounter [${TABLE}]: ${error.message}`);
  }

  /**
   * Método de Infraestrutura: Executa a RPC Stored Procedure get_loan_timeline_metrics no Supabase
   */
  async fetchLoanMetrics(timelineId, referenceDate = null) {
    // Disabled procedure / RPC calls
    return null;
  }

  async fetchExpenseMetrics(timelineId, referenceDate = null) {
    // Disabled procedure / RPC calls
    return null;
  }

  async fetchIncomeMetrics(timelineId, referenceDate = null) {
    // Disabled procedure / RPC calls
    return null;
  }

  async fetchInvestmentMetrics(timelineId, referenceDate = null) {
    // Disabled procedure / RPC calls
    return null;
  }

  async fetchBalanceMetrics(timeboardId, timelineId = null, startDate = '1900-01-01', referenceDate = null) {
    // Disabled procedure / RPC calls
    return null;
  }

  async getAll(filterFn = null) {
    const { data, error } = await supabase.from(TABLE).select('*');
    if (error) throw new Error(`Supabase getAll [timelines]: ${error.message}`);
    const rows = filterFn ? data.filter(filterFn) : data;
    return rows.map(rowToEntity);
  }

  async getAllByTimeboardId(timeboardId) {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('timeboard_id', timeboardId);

    if (error) throw new Error(
      `Supabase getAllByTimeboardId [timelines]: ${error.message}`
    );

    const entities = data.map(rowToEntity);
    for (const entity of entities) {
      if (entity) {
        const typeLower = (entity.type || '').toLowerCase();
        if (typeLower === 'loan' || typeLower === 'empréstimo' || typeLower === 'emprestimo') {
          const metrics = await this.fetchLoanMetrics(entity.id);
          if (metrics) {
            entity.loanHeaderResult = metrics;
            entity.procedureMetrics = metrics;
            entity.metrics = metrics;
          }
        } else if (typeLower === 'expense' || typeLower === 'despesa' || typeLower === 'gastos') {
          const expenseMetrics = await this.fetchExpenseMetrics(entity.id);
          if (expenseMetrics) {
            entity.expenseHeaderResult = expenseMetrics;
            entity.procedureMetrics = expenseMetrics;
            entity.metrics = expenseMetrics;
          }
        }
      }
    }
    return entities;
  }

  async getById(id) {
    const { data, error } = await supabase.from(TABLE).select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`Supabase getById [timelines]: ${error.message}`);
    const entity = rowToEntity(data);
    if (entity) {
      const typeLower = (entity.type || '').toLowerCase();
      if (typeLower === 'loan' || typeLower === 'empréstimo' || typeLower === 'emprestimo') {
        const metrics = await this.fetchLoanMetrics(id);
        if (metrics) {
          entity.loanHeaderResult = metrics;
          entity.procedureMetrics = metrics;
          entity.metrics = metrics;
        }
      } else if (typeLower === 'expense' || typeLower === 'despesa' || typeLower === 'gastos') {
        const expenseMetrics = await this.fetchExpenseMetrics(id);
        if (expenseMetrics) {
          entity.expenseHeaderResult = expenseMetrics;
          entity.procedureMetrics = expenseMetrics;
          entity.metrics = expenseMetrics;
        }
      }
    }
    return entity;
  }

  async findByTimeboardId(timeboardId) {
    const { data, error } = await supabase.from(TABLE).select('*').eq('timeboard_id', timeboardId);
    if (error) throw new Error(`Supabase findByTimeboardId [timelines]: ${error.message}`);
    const entities = (data || []).map(rowToEntity);
    for (const entity of entities) {
      if (entity) {
        const typeLower = (entity.type || '').toLowerCase();
        if (typeLower === 'loan' || typeLower === 'empréstimo' || typeLower === 'emprestimo') {
          const metrics = await this.fetchLoanMetrics(entity.id);
          if (metrics) {
            entity.loanHeaderResult = metrics;
            entity.procedureMetrics = metrics;
            entity.metrics = metrics;
          }
        } else if (typeLower === 'expense' || typeLower === 'despesa' || typeLower === 'gastos') {
          const expenseMetrics = await this.fetchExpenseMetrics(entity.id);
          if (expenseMetrics) {
            entity.expenseHeaderResult = expenseMetrics;
            entity.procedureMetrics = expenseMetrics;
            entity.metrics = expenseMetrics;
          }
        }
      }
    }
    return entities;
  }

  async findByType(type) {
    const { data, error } = await supabase.from(TABLE).select('*').eq('type', type);
    if (error) throw new Error(`Supabase findByType [timelines]: ${error.message}`);
    const entities = (data || []).map(rowToEntity);
    for (const entity of entities) {
      if (entity) {
        const typeLower = (entity.type || '').toLowerCase();
        if (typeLower === 'loan' || typeLower === 'empréstimo' || typeLower === 'emprestimo') {
          const metrics = await this.fetchLoanMetrics(entity.id);
          if (metrics) {
            entity.loanHeaderResult = metrics;
            entity.procedureMetrics = metrics;
            entity.metrics = metrics;
          }
        } else if (typeLower === 'expense' || typeLower === 'despesa' || typeLower === 'gastos') {
          const expenseMetrics = await this.fetchExpenseMetrics(entity.id);
          if (expenseMetrics) {
            entity.expenseHeaderResult = expenseMetrics;
            entity.procedureMetrics = expenseMetrics;
            entity.metrics = expenseMetrics;
          }
        }
      }
    }
    return entities;
  }

  async create(data) {
    const row = entityToRow(data);
    if (!row.tenant_id) {
      row.tenant_id = '9e3c3070-d4db-43be-ab03-3f852a9a81da';
    }
    const { data: created, error } = await supabase.from(TABLE).insert(row).select().single();
    if (error) throw new Error(`Supabase create [timelines]: ${error.message}`);
    return rowToEntity(created);
  }

  async update(id, updates) {
    const row = entityToRow(updates);
    const { data, error } = await supabase.from(TABLE).update(row).eq('id', id).select().maybeSingle();
    if (error) throw new Error(`Supabase update [timelines]: ${error.message}`);
    return data ? rowToEntity(data) : null;
  }

  async delete(id) {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw new Error(`Supabase delete [timelines]: ${error.message}`);
    return true;
  }
}

export const timelineRepository = new SupabaseTimelineRepository();
