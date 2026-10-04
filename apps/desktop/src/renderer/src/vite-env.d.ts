// Vite turns an import ending in ?worker into a constructor for that module as a web worker.
declare module "*?worker" {
  const WorkerConstructor: new () => Worker;
  export default WorkerConstructor;
}
