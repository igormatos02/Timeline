import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { EventRecurrence, EventUpdateMode } from '../../enums/index.js';
import { canChangeFollowing } from '../../../shared/finance/seriesEdits.js';
import { generateUUID } from '../../utils/uuid';

/**
 * Changes made right on the card: the amount, the title and the breakdown of the amount into parts
 * (a draft until saved). Recurring events change the following months too when allowed.
 */
export function useCardInlineEdits({ event, isPocketOutflowEvent, onUpdateEventDirect, normRec, t }) {
  const [isEditingAmount, setIsEditingAmount] = useState(false);
  // Pocket outflows are stored as negative amounts but edited as positive values
  const editableAmount = event.amount !== undefined ? (isPocketOutflowEvent ? Math.abs(Number(event.amount)) : event.amount) : '';
  const [tempAmount, setTempAmount] = useState(editableAmount);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [tempTitle, setTempTitle] = useState(event.title || '');
  // A past month only changes itself; from the current month on, the change reaches the following ones by default
  const canPropagate = canChangeFollowing(event.date, format(new Date(), 'yyyy-MM-dd'));
  const [propagateSubsequent, setPropagateSubsequent] = useState(canPropagate);
  const [isDesmembramentoExpanded, setIsDesmembramentoExpanded] = useState(false);
  const [draftSubparts, setDraftSubparts] = useState([]);
  const [newSubpartName, setNewSubpartName] = useState('');
  const [newSubpartAmount, setNewSubpartAmount] = useState('');
  const [editingSubpartIdx, setEditingSubpartIdx] = useState(null);

  const hasBreakdown = Array.isArray(event.breakdownItems) && event.breakdownItems.length > 0;

  useEffect(() => {
    setTempAmount(editableAmount);
  }, [event.amount]);

  useEffect(() => {
    setTempTitle(event.title || '');
  }, [event.title]);

  const canEditAmount = true;

  const isRecurring = (
    normRec === EventRecurrence.RECURRING ||
    normRec === EventRecurrence.LIMITED ||
    Boolean(event.seriesId)
  ) && normRec !== EventRecurrence.ONCE;

  const amountScope = isRecurring && canPropagate && propagateSubsequent ? EventUpdateMode.SUBSEQUENT : EventUpdateMode.SINGLE;

  const handleSaveAmount = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const num = Number(tempAmount);
    if (!isNaN(num) && num >= 0 && onUpdateEventDirect) {
      onUpdateEventDirect({
        ...event,
        amount: isPocketOutflowEvent ? -num : num,
        updateScope: amountScope
      });
    }
    setIsEditingAmount(false);
  };

  const handleCancelAmount = (e) => {
    if (e) e.stopPropagation();
    setTempAmount(editableAmount);
    setIsEditingAmount(false);
  };

  // Handlers para edição inline do Título / Nome
  const handleSaveTitle = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const trimmed = tempTitle.trim();
    if (trimmed && trimmed !== event.title && onUpdateEventDirect) {
      onUpdateEventDirect({
        ...event,
        previousTitle: event.title,
        name: trimmed,
        title: trimmed,
        updateScope: isRecurring ? EventUpdateMode.SUBSEQUENT : EventUpdateMode.SINGLE
      }, { successMessage: t('toast.titleChanged', { title: trimmed }) });
    }
    setIsEditingTitle(false);
  };

  const handleCancelTitle = (e) => {
    if (e) e.stopPropagation();
    setTempTitle(event.title || '');
    setIsEditingTitle(false);
  };

  // Abrir o painel de desmembramento carregando o estado de rascunho
  const openDesmembramento = (e) => {
    if (e) e.stopPropagation();
    const existing = event.breakdownItems ? JSON.parse(JSON.stringify(event.breakdownItems)) : [];
    setDraftSubparts(existing);
    setNewSubpartName('');
    setNewSubpartAmount(existing.length > 0 ? '' : (event.amount !== undefined ? event.amount.toString() : ''));
    setIsEditingAmount(false);
    setIsDesmembramentoExpanded(true);
  };

  // Salvar desmembramento definitivamente
  const handleSaveDesmembramento = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    let finalItems = [...draftSubparts];
    if (newSubpartName.trim()) {
      const amt = Number(newSubpartAmount) || 0;
      finalItems.push({
        id: generateUUID(),
        name: newSubpartName.trim(),
        amount: amt
      });
      setNewSubpartName('');
      setNewSubpartAmount('');
    }

    finalItems = finalItems.map((it) => ({
      ...it,
      amount: parseFloat(it.amount) || 0
    }));

    const calculatedSum = finalItems.reduce((acc, it) => acc + (parseFloat(it.amount) || 0), 0);

    if (onUpdateEventDirect) {
      onUpdateEventDirect({
        ...event,
        amount: finalItems.length > 0 ? calculatedSum : event.amount,
        breakdownItems: finalItems.length > 0 ? finalItems : undefined,
        updateScope: amountScope
      });
    }
    setIsDesmembramentoExpanded(false);
  };

  // Cancelar e fechar desmembramento sem guardar
  const handleCancelDesmembramento = (e) => {
    if (e) e.stopPropagation();
    setDraftSubparts(event.breakdownItems ? JSON.parse(JSON.stringify(event.breakdownItems)) : []);
    setNewSubpartName('');
    setNewSubpartAmount('');
    setIsDesmembramentoExpanded(false);
  };

  // Handlers para manipular o rascunho (draft)
  const handleDraftUpdateAmount = (idx, newAmountStr) => {
    setDraftSubparts((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, amount: newAmountStr } : it))
    );
  };

  const handleDraftUpdateName = (idx, newName) => {
    setDraftSubparts((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, name: newName } : it))
    );
  };

  const handleDraftDeleteSubpart = (idx, e) => {
    if (e) e.stopPropagation();
    setDraftSubparts((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleDraftAddSubpart = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (newSubpartName.trim()) {
      const amt = Number(newSubpartAmount) || 0;
      setDraftSubparts((prev) => [
        ...prev,
        { id: generateUUID(), name: newSubpartName.trim(), amount: amt }
      ]);
      setNewSubpartName('');
      setNewSubpartAmount('');
    }
  };

  return {
    amountScope,
    canEditAmount,
    canPropagate,
    draftSubparts,
    editingSubpartIdx,
    handleCancelAmount,
    handleCancelDesmembramento,
    handleCancelTitle,
    handleDraftAddSubpart,
    handleDraftDeleteSubpart,
    handleDraftUpdateAmount,
    handleDraftUpdateName,
    handleSaveAmount,
    handleSaveDesmembramento,
    handleSaveTitle,
    hasBreakdown,
    isDesmembramentoExpanded,
    isEditingAmount,
    isEditingTitle,
    isRecurring,
    newSubpartAmount,
    newSubpartName,
    openDesmembramento,
    propagateSubsequent,
    setEditingSubpartIdx,
    setIsDesmembramentoExpanded,
    setIsEditingAmount,
    setIsEditingTitle,
    setNewSubpartAmount,
    setNewSubpartName,
    setPropagateSubsequent,
    setTempAmount,
    setTempTitle,
    tempAmount,
    tempTitle
  };
}
