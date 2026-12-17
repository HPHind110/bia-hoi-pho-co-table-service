import React from 'react';
import {
  ITEM_STATUS,
  ITEM_STATUS_LABELS,
  TABLE_STATUS,
  TABLE_STATUS_LABELS,
} from '../constants/domainConstants.js';

export function TableStatusBadge({ status }) {
  const clsMap = {
    [TABLE_STATUS.AVAILABLE]: 'badge-available',
    [TABLE_STATUS.OCCUPIED]: 'badge-occupied',
    [TABLE_STATUS.WAITING_PAYMENT]: 'badge-pending-payment',
    [TABLE_STATUS.CLEANING]: 'badge-cleaning',
  };
  return (
    <span className={`badge ${clsMap[status] || ''}`}>
      {TABLE_STATUS_LABELS[status] || status}
    </span>
  );
}

export function ItemStatusBadge({ status }) {
  const clsMap = {
    [ITEM_STATUS.PENDING]: 'badge-item-pending',
    [ITEM_STATUS.PREPARING]: 'badge-item-preparing',
    [ITEM_STATUS.READY]: 'badge-item-ready',
    [ITEM_STATUS.SERVED]: 'badge-item-served',
    [ITEM_STATUS.CANCELLED]: 'badge-item-cancelled',
  };
  return (
    <span className={`badge ${clsMap[status] || ''}`}>
      {ITEM_STATUS_LABELS[status] || status}
    </span>
  );
}
