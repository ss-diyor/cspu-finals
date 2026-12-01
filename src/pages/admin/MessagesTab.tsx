import React, { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import type { ContactMessage, ContactMessageStatus, ContactTopic } from '../../types/quiz';
import { quizService } from '../../services/quizService';
import { BrandLoader } from '../../components/BrandLoader';

const TOPIC_COLORS: Record<ContactTopic, string> = {
  exam: '#2E5BFF',
  tech: '#E8453C',
  collab: '#17A673',
  other: '#D98D0B',
};

interface MessagesTabProps {
  onUnreadCountChange?: (count: number) => void;
}

export const MessagesTab: React.FC<MessagesTabProps> = ({ onUnreadCountChange }) => {
  const { t, errorText } = useI18n();
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'new' | 'resolved'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await quizService.listContactMessages();
      setMessages(list);
      onUnreadCountChange?.(list.filter((m) => m.status === 'new').length);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [errorText, onUnreadCountChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStatus = async (id: string, status: ContactMessageStatus) => {
    try {
      await quizService.updateContactMessageStatus(id, status);
      setMessages((prev) => {
        const next = prev.map((m) => (m.id === id ? { ...m, status } : m));
        onUnreadCountChange?.(next.filter((m) => m.status === 'new').length);
        return next;
      });
    } catch (err) {
      setError(errorText(err));
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(t.app.confirmDelete)) return;
    try {
      await quizService.deleteContactMessage(id);
      setMessages((prev) => {
        const next = prev.filter((m) => m.id !== id);
        onUnreadCountChange?.(next.filter((m) => m.status === 'new').length);
        return next;
      });
    } catch (err) {
      setError(errorText(err));
    }
  };

  const topicLabel = (topic: ContactTopic): string => {
    if (topic === 'exam') return t.contact.topicExamShort;
    if (topic === 'tech') return t.contact.topicTechShort;
    if (topic === 'collab') return t.contact.topicCollabShort;
    return t.contact.topicOtherShort;
  };

  const statusBadge = (status: ContactMessageStatus) => {
    if (status === 'new') {
      return {
        label: t.contact.inboxStatusNew,
        cls: 'bg-[#E7EEF6] text-[#1D3557]',
      };
    }
    if (status === 'resolved') {
      return {
        label: t.contact.inboxStatusResolved,
        cls: 'bg-[#E5F2EC] text-[#1F6B48]',
      };
    }
    return {
      label: t.contact.inboxStatusRead,
      cls: 'bg-[#EFEDE6] text-[#4E5563]',
    };
  };

  const filtered = messages.filter((m) => {
    if (filter === 'new') return m.status === 'new';
    if (filter === 'resolved') return m.status === 'resolved';
    return true;
  });

  const newCount = messages.filter((m) => m.status === 'new').length;
  const resolvedCount = messages.filter((m) => m.status === 'resolved').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-academic text-2xl sm:text-3xl font-semibold text-[#181A1F]">
            {t.contact.inboxTitle}
          </h1>
          <p className="text-sm text-[#4E5563] mt-1">{t.contact.inboxLead}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-[#EFEDE6] p-1 rounded-md gap-1">
            {(
              [
                { id: 'all', label: `${t.contact.inboxFilterAll} (${messages.length})` },
                { id: 'new', label: `${t.contact.inboxFilterNew} (${newCount})` },
                { id: 'resolved', label: `${t.contact.inboxFilterResolved} (${resolvedCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-3 py-1.5 rounded text-xs font-semibold cursor-pointer transition-colors ${
                  filter === opt.id
                    ? 'bg-[#FFFFFF] text-[#181A1F]'
                    : 'bg-transparent text-[#4E5563] hover:text-[#181A1F]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void load()}
            className="btn-secondary text-xs py-2 px-3"
          >
            {t.contact.inboxRefresh}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg bg-[#F8E8E8] text-[#9E2A2B] px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="sheet rounded-xl p-12">
          <BrandLoader size="sm" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="sheet rounded-xl p-10 text-center text-sm text-[#4E5563]">
          {t.contact.inboxEmpty}
        </div>
      ) : (
        <div className="space-y-3.5">
          {filtered.map((item) => {
            const st = statusBadge(item.status);
            const dateStr = new Date(item.created_at).toLocaleString();
            return (
              <article key={item.id} className="sheet rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-xs font-bold px-2.5 py-1 rounded bg-[#EFEDE6] text-[#181A1F]">
                      #{item.slip_code}
                    </span>
                    <span
                      className="text-xs font-bold px-2.5 py-1 rounded text-white"
                      style={{ backgroundColor: TOPIC_COLORS[item.topic] ?? '#1D3557' }}
                    >
                      {topicLabel(item.topic)}
                    </span>
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded ${st.cls}`}>
                      {st.label}
                    </span>
                  </div>
                  <span className="font-mono-tabular text-xs text-[#767D8A]">{dateStr}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#F6F5F0] px-4 py-2.5">
                    <div className="text-[11px] uppercase tracking-wider font-semibold text-[#767D8A]">
                      {t.contact.senderLabel}
                    </div>
                    <div className="text-sm font-bold text-[#181A1F] mt-0.5">
                      {item.sender_name}
                      {item.sender_group ? (
                        <span className="font-normal text-[#4E5563]"> · {item.sender_group}</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#F6F5F0] px-4 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] uppercase tracking-wider font-semibold text-[#767D8A]">
                        {t.contact.inboxReplyTo}
                      </div>
                      <div className="font-mono-tabular text-sm font-semibold text-[#181A1F] mt-0.5 truncate">
                        {item.reply_contact}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                          void navigator.clipboard.writeText(item.reply_contact).catch(() => {});
                        }
                        setCopiedId(item.id);
                        window.setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 1500);
                      }}
                      className="btn-ghost text-xs py-1 px-2.5 shrink-0"
                    >
                      {copiedId === item.id ? t.app.copied : t.app.copy}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-[#F2F0EA] p-4 text-sm text-[#181A1F] leading-relaxed whitespace-pre-wrap break-words">
                  {item.message}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {item.status === 'new' && (
                    <button
                      type="button"
                      onClick={() => void handleStatus(item.id, 'read')}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      {t.contact.inboxMarkRead}
                    </button>
                  )}
                  {item.status !== 'resolved' ? (
                    <button
                      type="button"
                      onClick={() => void handleStatus(item.id, 'resolved')}
                      className="btn-primary text-xs py-1.5 px-3"
                    >
                      {t.contact.inboxMarkResolved}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleStatus(item.id, 'new')}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      {t.contact.inboxReopen}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    className="btn-ghost text-xs py-1.5 px-3 text-[#9E2A2B] hover:bg-[#F8E8E8]"
                  >
                    {t.app.delete}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
