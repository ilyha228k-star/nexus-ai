# Compact local binary storage

Actual 390px and 320px audits showed the empty large-file block consuming a
large portion of the viewport before the project tree and editor. It is now
a native keyboard-accessible disclosure. Its title and compact file count /
sum of payload sizes stay visible; expand it for the original local upload,
storage description, complete size meaning, download and deletion controls.
A first nonempty result opens it; subsequent refreshes respect manual folding.
Account changes remove rows, total and tooltip immediately and close the
disclosure. A storage failure reveals its actual error.

No change to the 1GB limit, IndexedDB, cloud sync policy, file operations,
scope checks or deletion confirmation. Existing summary tests and new
mobile/upload/fold/scope tests cover the refactor.
