export function restrictToSingleAscii(input) {
    input.addEventListener('input', () => {
        input.value = input.value.replace(/[^\x00-\x7F]/g, '').slice(0, 1);
    });
}
