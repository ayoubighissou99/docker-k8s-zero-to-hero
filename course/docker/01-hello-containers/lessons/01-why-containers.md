---
title: Why containers exist
scene:
  title: '"But it works on my machine!"'
  grid: [24, 14]
  boxes:
    - {id: laptop, label: Your laptop, at: [0, 1], size: [10, 13]}
    - {id: server, label: A server, at: [14, 1], size: [10, 13]}
    - {id: pack1, label: Container, at: [1, 2], size: [8, 8], tone: blue, hidden: true}
    - {id: pack2, label: Container, at: [15, 2], size: [8, 8], tone: blue, hidden: true}
  nodes:
    - {id: app1, kind: app, label: Your app, at: [2, 3], size: [6, 2]}
    - {id: py1, kind: file, label: Python 3.12, at: [2, 5], size: [6, 2]}
    - {id: lib1, kind: file, label: Libraries v2, at: [2, 7], size: [6, 2]}
    - {id: os1, kind: os, label: macOS, at: [2, 11], size: [6, 2]}
    - {id: app2, kind: app, label: Your app, at: [16, 3], size: [6, 2], hidden: true}
    - {id: py2, kind: file, label: Python 3.8, at: [16, 5], size: [6, 2], tone: amber}
    - {id: lib2, kind: file, label: Libraries v1, at: [16, 7], size: [6, 2], tone: amber}
    - {id: os2, kind: os, label: Linux, at: [16, 11], size: [6, 2]}
    - {id: app3, kind: app, label: Your app, at: [16, 3], size: [6, 2], hidden: true}
    - {id: py3, kind: file, label: Python 3.12, at: [16, 5], size: [6, 2], hidden: true}
    - {id: lib3, kind: file, label: Libraries v2, at: [16, 7], size: [6, 2], hidden: true}
  steps:
    - say: "On your laptop the app runs fine: it finds exactly the Python version and the libraries it was written for."
      do:
        - set: {id: app1, state: running}
        - pulse: [app1]
    - say: "Now you copy the app to a server, so that other people can use it."
      do:
        - send: {from: app1, to: app2, label: copy}
        - show: [app2]
    - say: 'The server has **different versions** installed. The app crashes. The classic complaint: *"but it works on my machine!"*'
      do:
        - pulse: [py2, lib2]
        - set: {id: app2, state: error}
    - say: "A **container** fixes this: pack the app *together with* everything it needs into one sealed box."
      do:
        - hide: [app2]
        - show: [pack1]
        - pulse: [app1, py1, lib1]
    - say: "Then ship the box instead of the app. The server no longer needs the right versions installed. It only needs Docker."
      do:
        - hide: [py2, lib2]
        - send: {from: py1, to: py3, label: the whole box}
        - show: [pack2, app3, py3, lib3]
        - set: {id: app3, state: running}
    - say: "Same box, same behaviour: on your laptop, on a colleague's PC, on a server, in the cloud. That promise is why containers took over the industry."
      do:
        - focus: [pack1, pack2, app1, py1, lib1, app3, py3, lib3]
---
Imagine you have written a small program. On your laptop it works perfectly. You send it to a friend, and on their computer it crashes straight away.

Nothing is wrong with your code. The **surroundings** are different: another version of the programming language, a missing library, a different operating system, a setting you changed two years ago and forgot about.

This is one of the oldest problems in software. It even has a nickname: *"it works on my machine"*.

## The idea: ship the surroundings too

Before the 1950s, loading a cargo ship was slow and messy. Sacks, barrels and crates of every shape were carried on board one by one. Then came the **shipping container**: a steel box of a standard size. Whatever is inside (bananas, phones, furniture), every ship, crane and truck in the world can handle the box in exactly the same way.

Software containers copy that idea:

- **Inside the box:** your app *and everything it needs to run*: the right language version, the libraries, the settings.
- **Outside the box:** any computer that has a container engine, such as Docker. It does not care what is inside.

> **Key idea:** a container packages an application together with its surroundings, so it runs the same way everywhere.

## What you gain

| Without containers | With containers |
| --- | --- |
| "Install these 12 things first, in this order…" | One command starts the app |
| Two apps need different versions of the same library and fight | Each app lives in its own box |
| Works on the laptop, breaks on the server | Same box in both places |
| Setting up a new teammate takes days | Minutes |

Press **play** on the right to watch the problem and the fix. In the next lesson we look at how a container differs from a virtual machine, and then you will run your first one.
