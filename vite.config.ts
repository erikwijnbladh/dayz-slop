import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    // Core math and WebGL shaders can be cached independently from game code.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /three[\\/]build[\\/]three\.core\.js/ },
            { name: 'three-webgl', test: /three[\\/]build[\\/]three\.module\.js/ },
          ],
        },
      },
    },
  },
})
