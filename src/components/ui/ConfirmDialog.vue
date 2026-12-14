<script setup>
import AppModal from './AppModal.vue'
import AppButton from './AppButton.vue'

const props = defineProps({
  title: { type: String, required: true },
  message: { type: String, required: true },
  confirmLabel: { type: String, default: 'Delete' },
  busyLabel: { type: String, default: 'Deleting…' },
  busy: Boolean,
  error: { type: String, default: '' },
})
const emit = defineEmits(['confirm', 'cancel'])
</script>

<template>
  <AppModal :title="props.title" :busy="props.busy" @close="emit('cancel')">
    <p class="message">{{ props.message }}</p>
    <p v-if="props.error" class="error-message" role="alert">{{ props.error }}</p>
    <div class="actions">
      <AppButton variant="secondary" :disabled="props.busy" @click="emit('cancel')">Cancel</AppButton>
      <AppButton variant="danger" :disabled="props.busy" @click="emit('confirm')">
        {{ props.busy ? props.busyLabel : props.confirmLabel }}
      </AppButton>
    </div>
  </AppModal>
</template>

<style scoped>
.message { line-height: 1.6; }
.error-message { margin-top: 12px; }
.actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 22px; }
</style>
