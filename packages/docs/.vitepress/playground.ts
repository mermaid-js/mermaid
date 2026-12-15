import { computed, ref, shallowRef } from 'vue';

export function usePlayground<T extends { id: string; code: string; typoCode: string }>(
  samples: readonly T[]
) {
  const activeSample = shallowRef(samples[0]!);
  const drafts = new Map<string, string>();
  const source = ref(activeSample.value.code);
  const beforeTypo = ref<string>();
  const typoActive = computed(() => beforeTypo.value !== undefined);

  function select(sample: T) {
    if (sample === activeSample.value) return;
    drafts.set(activeSample.value.id, beforeTypo.value ?? source.value);
    beforeTypo.value = undefined;
    activeSample.value = sample;
    source.value = drafts.get(sample.id) ?? sample.code;
  }

  function toggleTypo() {
    if (beforeTypo.value === undefined) {
      beforeTypo.value = source.value;
      source.value = activeSample.value.typoCode;
    } else {
      source.value = beforeTypo.value;
      beforeTypo.value = undefined;
    }
  }

  return { activeSample, source, typoActive, select, toggleTypo };
}
