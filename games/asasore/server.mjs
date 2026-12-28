import { createServer } from "node:http";
import next from "next";
import { Server } from "socket.io";

const dev = process.env.NODE_ENV !== "production";
const hostname = "localhost";
const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const app = next({ dev, hostname, port });
const handler = app.getRequestHandler();

const rooms = {};

app.prepare().then(() => {
  const httpServer = createServer(handler);
  const io = new Server(httpServer, { path: `${process.env.BASE_PATH ?? ""}/socket.io` });

  io.on("connection", (socket) => {
    console.log("A user connected:", socket.id);

    socket.on("join_room", ({ room_id, name, role }) => {
      socket.join(room_id);
      
      if (role === 'player') {
        const room = rooms[room_id] || { id: room_id, current_topic: '', players: [], correct_answer: null };
        rooms[room_id] = room;

        const player_number = room.players.length + 1;
        const newPlayer = {
          id: socket.id,
          room_id,
          name,
          player_number,
          answer: '',
          status: 'thinking' // 'thinking' | 'answered' | 'opened'
        };
        room.players.push(newPlayer);

        io.to(room_id).emit("room_state", room);
      } else {
        const room = rooms[room_id] || { id: room_id, current_topic: '', players: [], correct_answer: null };
        rooms[room_id] = room;
        socket.emit("room_state", room);
      }
    });

    socket.on("set_topic", ({ room_id, topic }) => {
      if (rooms[room_id]) {
        rooms[room_id].current_topic = topic;
        rooms[room_id].correct_answer = null;
        rooms[room_id].players.forEach(p => {
          p.answer = '';
          p.status = 'thinking';
        });
        io.to(room_id).emit("room_state", rooms[room_id]);
      }
    });

    socket.on("submit_answer", ({ room_id, answer }) => {
      if (rooms[room_id]) {
        const player = rooms[room_id].players.find(p => p.id === socket.id);
        if (player) {
          player.answer = answer;
          player.status = 'answered';
          io.to(room_id).emit("room_state", rooms[room_id]);
        }
      }
    });

    socket.on("open_answer", ({ room_id }) => {
      if (rooms[room_id]) {
        const player = rooms[room_id].players.find(p => p.id === socket.id);
        if (player) {
          player.status = 'opened';
          io.to(room_id).emit("room_state", rooms[room_id]);
        }
      }
    });
    
    socket.on("open_all", ({ room_id }) => {
      if (rooms[room_id]) {
        rooms[room_id].players.forEach(p => {
          if (p.status === 'answered') {
            p.status = 'opened';
          }
        });
        io.to(room_id).emit("room_state", rooms[room_id]);
      }
    });

    socket.on("reset_all", ({ room_id }) => {
      if (rooms[room_id]) {
        rooms[room_id].correct_answer = null;
        rooms[room_id].players.forEach(p => {
          p.answer = '';
          p.status = 'thinking';
        });
        io.to(room_id).emit("room_state", rooms[room_id]);
      }
    });

    socket.on("reset_player", ({ room_id, player_id }) => {
      if (rooms[room_id]) {
        const player = rooms[room_id].players.find(p => p.id === player_id);
        if (player) {
          player.answer = '';
          player.status = 'thinking';
          io.to(room_id).emit("room_state", rooms[room_id]);
        }
      }
    });

    socket.on("set_correct_answer", ({ room_id, answer }) => {
      if (rooms[room_id]) {
        rooms[room_id].correct_answer = answer;
        io.to(room_id).emit("room_state", rooms[room_id]);
      }
    });

    socket.on("kick_player", ({ room_id, player_id }) => {
      if (rooms[room_id]) {
        const room = rooms[room_id];
        const playerIndex = room.players.findIndex(p => p.id === player_id);
        if (playerIndex !== -1) {
          room.players.splice(playerIndex, 1);
          room.players.forEach((p, index) => {
            p.player_number = index + 1;
          });
          io.to(room_id).emit("room_state", room);
        }
      }
    });

    socket.on("rename_player", ({ room_id, player_id, new_name }) => {
      if (rooms[room_id]) {
        const player = rooms[room_id].players.find(p => p.id === player_id);
        if (player) {
          player.name = new_name;
          io.to(room_id).emit("room_state", rooms[room_id]);
        }
      }
    });

    socket.on("disconnect", () => {
      console.log("A user disconnected:", socket.id);
      for (const roomId in rooms) {
        const room = rooms[roomId];
        const playerIndex = room.players.findIndex(p => p.id === socket.id);
        if (playerIndex !== -1) {
          room.players.splice(playerIndex, 1);
          room.players.forEach((p, index) => {
            p.player_number = index + 1;
          });
          io.to(roomId).emit("room_state", room);
        }
      }
    });
  });

  httpServer
    .once("error", (err) => {
      console.error(err);
      process.exit(1);
    })
    .listen(port, process.env.HOST, () => {
      console.log(`> Ready on http://${hostname}:${port}`);
    });
});
