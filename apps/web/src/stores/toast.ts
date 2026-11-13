import { defineStore } from 'pinia';
import { ref } from 'vue';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'error';
}

export const useToastStore = defineStore('toast', () => {
  const messages = ref<ToastMessage[]>([]);
  let nextId = 1;

  function push(text: string, tone: ToastMessage['tone'] = 'info'): void {
    const id = nextId;
    nextId += 1;
    messages.value.push({ id, text, tone });
    window.setTimeout(() => {
      messages.value = messages.value.filter((message) => message.id !== id);
    }, 2600);
  }

  return { messages, push };
});
